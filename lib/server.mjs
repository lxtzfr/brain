import { existsSync, readFileSync, statSync, watch } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { gitState } from './backup.mjs'
import { captureAndSave } from './capture.mjs'
import { recentCommits } from './commit.mjs'
import { BrainError } from './errors.mjs'
import { deleteInbox, inbox } from './inbox.mjs'
import { linkGraph, linkResolver, rewriteLinks } from './links.mjs'
import { lint } from './lint.mjs'
import { loadNotes } from './notes.mjs'
import { PKG_ROOT, pkg } from './package.mjs'
import { projects } from './projects.mjs'
import { setRemoteEnabled } from './remote.mjs'
import { search } from './search.mjs'
import { checkSources, readSources } from './sources.mjs'
import { latestReport, status } from './status.mjs'
import { addTodo, todos, updateTodo } from './todos.mjs'
import { checkForUpdate } from './version.mjs'

// The viewer's build (`pnpm web:build`), committed: an install from GitHub gets it without building anything.
export const WEB_DIR = join(PKG_ROOT, 'web', 'build')
// The SPA shell TanStack Start prerenders: every path that is not a file gets it (client-side routes).
const SHELL = '_shell.html'
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

/**
 * The daemon's HTTP handler for one brain: a JSON API under /api, server-sent events (/api/events), the viewer's files
 * otherwise. Local only: the Host header must name this machine, a POST must be JSON (no cross-site form posts).
 */
export function createApp(home, { scheduler = null, remote = null, daemon = null, webDir = WEB_DIR } = {}) {
  let cache = null
  const notes = () => (cache ??= loadNotes(home))
  const clients = new Set()

  const broadcast = (event, data) => {
    for (const res of clients) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  }

  const noteView = (rel) => {
    const all = notes()
    const note = all.find((n) => n.rel === rel)
    if (!note) throw new HttpError(404, `no note ${rel}`)
    const resolve = linkResolver(home, all.map((n) => n.rel))
    const backlinks = linkGraph(home, all)
      .links.filter((l) => l.target === rel && l.source !== rel)
      .map((l) => all.find((n) => n.rel === l.source))
      .map((n) => ({ rel: n.rel, title: n.title, summary: n.summary }))
    const file = join(home, rel)
    return {
      rel,
      title: note.title,
      summary: note.summary,
      tags: note.tags,
      data: note.data ?? {},
      // The page shows the title above the body: its own `# Title` line would repeat it.
      body: rewriteLinks(note.body.replace(/^\s*#\s+(.+)\n*/, (line, heading) => (heading.trim() === note.title ? '' : line)), rel, resolve),
      backlinks,
      file,
      modified: statSync(file).mtimeMs,
    }
  }

  const listView = () =>
    notes().map((n) => ({
      rel: n.rel,
      title: n.title,
      summary: n.summary,
      tags: n.tags,
      type: typeof n.data?.type === 'string' ? n.data.type : null,
      updated: n.data?.updated ? String(n.data.updated) : null,
      modified: statSync(join(home, n.rel)).mtimeMs,
    }))

  const routes = {
    // The shared daemon module's health and shutdown, behind this handler's Host and JSON checks.
    'GET /api/health': () => daemon?.healthBody() ?? { version: pkg.version, home, pid: process.pid },
    'GET /api/overview': async () => ({
      version: pkg.version,
      home,
      status: status(home, notes()),
      git: gitState(home),
      update: await checkForUpdate(),
      report: latestReport(home),
      jobs: scheduler?.list() ?? [],
    }),
    'GET /api/notes': listView,
    'GET /api/note': ({ query }) => noteView(query.get('rel') ?? ''),
    'GET /api/search': ({ query }) => search(notes(), query.get('q') ?? '', { limit: Number(query.get('limit')) || 50 }),
    'GET /api/graph': () => linkGraph(home, notes()),
    'GET /api/activity': ({ query }) => recentCommits(home, Math.min(Number(query.get('limit')) || 30, 200)),
    'GET /api/lint': () => lint(home, notes()),
    'GET /api/projects': () => projects(notes()),
    'GET /api/sources': () => readSources(home),
    'POST /api/sources/check': () => checkSources(home),
    'POST /api/capture': ({ body }) => {
      cache = null
      return captureAndSave(home, String(body.text ?? ''))
    },
    'GET /api/inbox': () => inbox(home),
    'POST /api/inbox/delete': ({ body }) => {
      cache = null
      return deleteInbox(home, { rel: String(body.rel ?? ''), line: body.line ?? null, raw: String(body.raw ?? '') })
    },
    'GET /api/todos': () => todos(home),
    'POST /api/todos/add': ({ body }) => {
      cache = null
      return addTodo(home, { text: body.text, due: body.due || null })
    },
    'POST /api/todos/update': ({ body }) => {
      cache = null
      return updateTodo(home, { rel: String(body.rel ?? ''), line: body.line, raw: String(body.raw ?? ''), action: String(body.action ?? '') })
    },
    'GET /api/jobs': () => scheduler?.list() ?? [],
    'POST /api/jobs/run': ({ body }) => {
      if (!scheduler?.run(String(body.id))) throw new HttpError(409, `job ${body.id} is unknown or already running`)
      return { queued: body.id }
    },
    'GET /api/jobs/log': ({ query }) => ({ text: scheduler?.logOf(query.get('id') ?? '') ?? '' }),
    // Remote Control (lib/remote.mjs): its state. POST { enabled } turns it on or off in the machine config (as
    // `brain daemon remote on|off`), { restart: true } restarts it; with neither, it follows the config again.
    'GET /api/remote': () => remote?.state() ?? null,
    'POST /api/remote': ({ body }) => {
      if (!remote) throw new HttpError(409, 'no Remote Control in this daemon')
      if (body.enabled !== undefined && typeof body.enabled !== 'boolean') throw new HttpError(400, 'enabled: true or false')
      if (typeof body.enabled === 'boolean') setRemoteEnabled(body.enabled)
      return body.restart ? remote.restart() : remote.apply()
    },
    'POST /api/shutdown': () => {
      if (!daemon) throw new HttpError(409, 'not the daemon')
      return daemon.shutdown()
    },
  }

  async function handler(req, res) {
    const url = new URL(req.url, 'http://localhost')
    try {
      const port = req.socket.localPort
      if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host)) throw new HttpError(403, 'local requests only')
      if (url.pathname === '/api/events') return events(req, res)
      if (!url.pathname.startsWith('/api/')) return serveFile(res, webDir, url.pathname)
      const route = routes[`${req.method} ${url.pathname}`]
      if (!route) throw new HttpError(404, `no route ${req.method} ${url.pathname}`)
      let body = {}
      if (req.method === 'POST') {
        if (!String(req.headers['content-type']).startsWith('application/json')) throw new HttpError(415, 'JSON only')
        body = JSON.parse((await readBody(req)) || '{}')
      }
      send(res, 200, await route({ query: url.searchParams, body }))
    } catch (error) {
      const status = error.status ?? (error instanceof BrainError || error instanceof SyntaxError ? 400 : 500)
      send(res, status, { error: error.message })
    }
  }

  function events(req, res) {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' })
    res.write(': connected\n\n')
    clients.add(res)
    req.on('close', () => clients.delete(res))
  }

  return {
    handler,
    broadcast,
    /** The notes changed on disk: drop the cache, tell the open pages. */
    changed() {
      cache = null
      broadcast('changed', { at: Date.now() })
    },
    closeEvents() {
      for (const res of clients) res.end()
      clients.clear()
    },
  }
}

function send(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(data))
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (chunk) => {
      data += chunk
      if (data.length > 1_000_000) reject(new HttpError(413, 'body too large'))
    })
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

function serveFile(res, dir, pathname) {
  const shell = join(dir, SHELL)
  if (!existsSync(shell)) {
    res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' })
    return res.end(`the viewer is not built (${dir}): pnpm web:build`)
  }
  let rel = ''
  try {
    rel = normalize(decodeURIComponent(pathname)).replace(/^[/\\]+/, '')
  } catch {}
  const file = join(dir, rel)
  // A `..` in the path must not leave the viewer's folder.
  const inside = file.startsWith(dir.endsWith(sep) ? dir : dir + sep)
  if (rel && inside && existsSync(file) && statSync(file).isFile()) {
    // Vite hashes asset names: a URL never changes content.
    const cache = rel.startsWith(`assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache'
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': cache })
    return res.end(readFileSync(file))
  }
  res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache' })
  res.end(readFileSync(shell))
}

/**
 * Serves `home` on 127.0.0.1:`port` with its scheduler, and tells the open pages when a note changes on disk (an
 * agent, an editor, a pull). Returns { server, app, close }.
 */
export function startServer(home, { port, scheduler, remote, daemon, log = () => {} }) {
  const app = createApp(home, { scheduler, remote, daemon })
  const server = createServer(app.handler)
  let timer = null
  let watcher = null
  try {
    watcher = watch(home, { recursive: true }, (_, file) => {
      const path = String(file ?? '').replaceAll('\\', '/')
      // Git's own files and the daemon's state change all the time without a note changing.
      if (path.startsWith('.git/') || path === '.git' || !path.endsWith('.md')) return
      clearTimeout(timer)
      timer = setTimeout(() => app.changed(), 300)
    })
  } catch (error) {
    log(`no live updates (${error.message}): pages refresh on reload`)
  }
  server.listen(port, '127.0.0.1')
  return {
    server,
    app,
    close() {
      watcher?.close()
      app.closeEvents()
      server.close()
    },
  }
}
