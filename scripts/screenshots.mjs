// The showcase's screenshots (docs/screenshots/*.png, `pnpm screenshots`): the real viewer (web/build, `pnpm web:build`
// first) and API over a made-up brain in a temp folder, captured by headless Chrome. Nothing of this machine shows: the
// home, config and cache dirs point at temp folders, the code roots hold made-up clones.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const OUT = join(ROOT, 'docs', 'screenshots')
const tmp = mkdtempSync(join(tmpdir(), 'brain-shots-'))
const home = join(tmp, 'brain')
const code = join(tmp, 'code')
// Chrome keeps the real environment: a temp USERPROFILE stops it from starting on Windows.
const chromeEnv = { ...process.env }
for (const [key, dir] of [['HOME', 'user'], ['USERPROFILE', 'user'], ['BRAIN_CONFIG_DIR', 'config'], ['BRAIN_CACHE_DIR', 'cache'], ['PORLOCAL_HOME', 'porlocal']]) {
  process.env[key] = join(tmp, dir)
  mkdirSync(process.env[key], { recursive: true })
}
writeFileSync(join(process.env.BRAIN_CONFIG_DIR, 'config.json'), JSON.stringify({ codeRoots: [code] }))

const { brainDaemon } = await import('../lib/daemon.mjs')
const { writeManifest } = await import('../lib/home.mjs')
const { pkg } = await import('../lib/package.mjs')
const { capture } = await import('../lib/capture.mjs')
const { lint } = await import('../lib/lint.mjs')
const { loadNotes } = await import('../lib/notes.mjs')
const { createApp } = await import('../lib/server.mjs')
const { writeReport, writeState } = await import('../lib/status.mjs')

// ---- A made-up brain: Sam, two projects, a homelab, a few people ---------------------------------------------------
const ago = (minutes) => Date.now() - minutes * 60000
const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10)
const note = (summary, type, tags, body, extra = '') => `---\nsummary: ${summary}\ntype: ${type}\ntags: [${tags.join(', ')}]\nupdated: ${day(-2)}\n${extra}---\n${body}`
const NOTES = {
  'me/profile.md': note('Who Sam is: work, languages, how to work with them', 'profile', ['me'], '# Profile\n\nFreelance developer in Lyon, TypeScript and Go. Works with [[jane-doe]] on [[acme-shop]].\n\n- French with friends, English in code and issues.\n- Prefers short answers, decisions last.\n- Mornings for deep work: no meetings before 11:00.\n'),
  'me/preferences.md': note('How Sam likes agents to work', 'preferences', ['me', 'agents'], '# Preferences\n\n- Commit when a task is done and checked; never push unasked.\n- pnpm, never npm. Tests before a fix is called done.\n- Dark theme everywhere, see [[tools]].\n'),
  'people/jane-doe.md': note('Jane Doe: product owner at Acme', 'person', ['acme'], '# Jane Doe\n\nProduct owner of [[acme-shop]]. Reviews every release on Thursday.\n\n- Prefers a short Loom to a long message.\n- Owns the checkout roadmap: see [[checkout]].\n'),
  'people/leo-martin.md': note('Leo Martin: backend developer at Acme', 'person', ['acme'], '# Leo Martin\n\nBackend developer on [[acme-shop]]: payments and the order API. Knows the [[homelab]] too.\n'),
  'projects/acme-shop/README.md': note('Acme shop: the online store rebuilt for Acme', 'project', ['acme', 'client'], '# Acme shop\n\nThe store Acme sells its bikes on, rebuilt in 2026: TanStack Start front end, Go API, Postgres.\n\n- **Status**: live since October, phase 2 (checkout) in progress.\n- **Code**: `github.com/acme/shop-web`, `github.com/acme/shop-api`.\n- **Tracker**: GitHub issues on both repos. **Deploys**: Dokploy on the [[homelab]] for staging.\n- **People**: [[jane-doe]] (product), [[leo-martin]] (backend).\n\n## Subjects\n\n- [[checkout]]: the new payment flow and its decisions.\n- [[search]]: product search, Meilisearch.\n\n## Todo\n\n- [ ] Send the phase 2 estimate to Jane due:' + day(-1) + '\n- [ ] Rotate the staging database password due:' + day(0) + '\n- [x] Migrate images to the CDN\n', 'status: active\nrepos:\n  - https://github.com/acme/shop-web\n  - https://github.com/acme/shop-api\n'),
  'projects/acme-shop/checkout.md': note('Acme checkout: state and decisions', 'subject', ['acme', 'payments'], '# Checkout\n\nOne page, guest checkout allowed, Stripe Payment Element.\n\n## Decisions\n\n- **2026-11-18**: Stripe over Adyen: Acme already has an account, fees equal at their volume. Adyen set aside (onboarding of 6 weeks).\n- **2026-11-25**: no account required to pay; an account is offered after the order.\n\n## Todo\n\n- [ ] Handle 3-D Secure on saved cards due:' + day(6) + '\n- [ ] Ask [[jane-doe]] about invoices for companies\n'),
  'projects/acme-shop/search.md': note('Acme product search with Meilisearch', 'subject', ['acme', 'search'], '# Search\n\nMeilisearch on the [[homelab]], synced from the API on every product change. Typo tolerance on, facets: size, colour, price.\n'),
  'projects/homelab/README.md': note('Homelab: the home server running staging and backups', 'project', ['infra'], '# Homelab\n\nA small Proxmox box: staging for [[acme-shop]], Meilisearch, backups of the laptops.\n\n- **Access**: SSH key in the vault, item `ssh/home/pve/sam`.\n- **Backups**: nightly to an external disk, weekly offsite.\n\n- [ ] Replace the backup disk (SMART warnings) due:' + day(12) + '\n', 'status: active\n'),
  'projects/blog/README.md': note('Personal blog: notes on TypeScript and tooling', 'project', ['writing'], '# Blog\n\nAstro, deployed on Cloudflare Pages. A post a month, drafts in `notes/ideas.md`.\n', 'status: paused\nrepo: https://github.com/sam/blog\n'),
  'notes/ideas.md': note('Ideas for posts and side projects', 'list', ['ideas', 'writing'], '# Ideas\n\n- A post on worktrees for parallel agent sessions.\n- A CLI to diff two Postgres schemas, for [[acme-shop]] migrations.\n- Self-hosted photo backup on the [[homelab]].\n'),
  'notes/todo.md': note('Todos not tied to a project', 'todo', ['todo'], '# Todo\n\n- [ ] Renew the domain names due:' + day(3) + '\n- [ ] Book the accountant for the yearly closing due:' + day(20) + '\n- [ ] Try the new Postgres 18 features on the [[homelab]]\n'),
  'notes/tools.md': note('Editor, terminal and laptop setup', 'setup', ['tools'], '# Tools\n\nVS Code, Windows Terminal, pnpm, Docker Desktop. Dotfiles in `github.com/sam/dotfiles`; the [[blog]] tells the story.\n'),
  'sources.md': `---\nsummary: Tools and CLIs that hold live data, and the commands that read them\ntype: registry\ntags: [tools, cli]\nupdated: ${day(-6)}\n---\n# Sources\n\n## github\ncli: gh\ncheck: node --version\nread: gh repo list, gh issue list -R <owner>/<repo>, gh pr view <n>\nwrite (ask first): gh issue create, gh pr merge\naccount: sam\n\n## cloudflare\ncli: cf\ncheck: node --version\nread: cf zones list, cf dns records list --zone <domain>\nwrite (ask first): cf dns records create|edit|delete\n\n## bitwarden\ncli: bw\ncheck: node --version\nread: bw list items --search <name>\naccount: sam@example.com\n`,
}
const git = (...args) => execFileSync('git', args, { cwd: home, stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_NAME: 'Sam', GIT_AUTHOR_EMAIL: 'sam@example.com', GIT_COMMITTER_NAME: 'Sam', GIT_COMMITTER_EMAIL: 'sam@example.com' } })
mkdirSync(home)
git('init', '-q', '-b', 'main')
writeManifest(home, { brain: pkg.version, files: {} })
const commits = [
  [['me/profile.md', 'me/preferences.md', 'sources.md', 'notes/tools.md'], 'brain: set up', -9],
  [['projects/homelab/README.md', 'projects/blog/README.md'], 'brain: save projects/homelab/README.md, projects/blog/README.md', -7],
  [['projects/acme-shop/README.md', 'people/jane-doe.md', 'people/leo-martin.md'], 'brain: save projects/acme-shop/README.md', -5],
  [['projects/acme-shop/search.md', 'notes/ideas.md'], 'brain: save projects/acme-shop/search.md', -3],
  [['projects/acme-shop/checkout.md', 'notes/todo.md'], 'brain: save projects/acme-shop/checkout.md, notes/todo.md', -1],
]
for (const [files, message, offset] of commits) {
  const when = new Date(`${day(offset)}T18:30:00`)
  for (const rel of files) {
    mkdirSync(dirname(join(home, rel)), { recursive: true })
    writeFileSync(join(home, rel), NOTES[rel])
    utimesSync(join(home, rel), when, when)
  }
  git('add', '-A')
  process.env.GIT_COMMITTER_DATE = when.toISOString()
  git('commit', '-q', '-m', message, '--date', when.toISOString())
}
delete process.env.GIT_COMMITTER_DATE
capture(home, 'Jane wants the checkout demo moved to Friday', new Date(ago(95)))
capture(home, 'Look at the vector search of Meilisearch for [[search]]', new Date(ago(20)))
writeState(home, { lastGarden: day(-1), gardenedAt: `${day(-1)} 03:00` })
writeReport(home, '# Tidying\n\n- Filed 4 inbox items: 2 into [[checkout]], 1 into [[homelab]], 1 into notes/todo.md.\n- Merged `notes/stripe.md` into [[checkout]].\n- Linked [[leo-martin]] from [[homelab]].\n', new Date(Date.now() - 86400000))
git('add', '-A')
git('commit', '-q', '-m', 'brain: tidy')
// A private remote, everything pushed: the viewer shows the brain synced.
execFileSync('git', ['init', '-q', '--bare', join(tmp, 'remote.git')])
git('remote', 'add', 'origin', join(tmp, 'remote.git'))
git('push', '-q', '-u', 'origin', 'main')
for (const issue of lint(home, loadNotes(home))) console.log(`[shots] lint: ${JSON.stringify(issue)}`)

// Made-up clones, so the projects page finds them on "this machine".
for (const [owner, name] of [['acme', 'shop-web'], ['acme', 'shop-api'], ['sam', 'blog'], ['sam', 'dotfiles']]) {
  const dir = join(code, owner, name)
  mkdirSync(dir, { recursive: true })
  execFileSync('git', ['init', '-q'], { cwd: dir })
  execFileSync('git', ['remote', 'add', 'origin', `https://github.com/${owner}/${name}.git`], { cwd: dir })
}

// ---- The server: the real API and viewer ---------------------------------------------------------------------------
if (!existsSync(join(ROOT, 'web', 'build', '_shell.html'))) throw new Error('no web/build: run pnpm web:build first')
// The daemon's jobs and Remote Control as a machine running them shows them: never run here.
const scheduler = {
  list: () => [
    { id: 'sync', title: 'Pull and save', schedule: 'every 15 min', state: 'idle', lastRun: ago(6), ok: true, summary: 'pulled 1 commit, saved 2 notes', duration: 2300, nextRun: ago(-9) },
    { id: 'garden', title: 'Tidy (brain-garden)', schedule: '03:00, when due', state: 'idle', lastRun: ago(60 * 20), ok: true, summary: 'tidied, report in .brain/reports', duration: 184000, nextRun: ago(-60 * 4) },
  ],
  run: () => false,
  logOf: () => '',
}
const remote = { state: () => ({ enabled: false, status: 'off', pid: null, url: null, lastError: null, fix: null, retryAt: null, restarts: 0 }) }
const app = createApp(home, { daemon: brainDaemon(home), scheduler, remote })
const server = createServer(app.handler)
await new Promise((r) => server.listen(0, '127.0.0.1', r))
// The daemon module checks the Host against the daemon's port, read when a request comes.
process.env.BRAIN_PORT = String(server.address().port)
const base = `http://127.0.0.1:${server.address().port}`

// ---- Chrome over the DevTools protocol -----------------------------------------------------------------------------
const CHROME = process.env.CHROME ?? [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => existsSync(p))
if (!CHROME) throw new Error('no Chrome found: set CHROME to its path')
const profile = join(tmp, 'chrome')
const PORT = 9300 + Math.floor(Math.random() * 500)
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars', '--lang=en-US', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', env: chromeEnv })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let page
for (let i = 0; i < 60 && !page; i++) {
  await sleep(250)
  try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page') } catch {}
}
if (!page) throw new Error('Chrome did not start')
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r))
let seq = 0
const pending = new Map()
const errors = []
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
})
const send = (method, params = {}) => new Promise((r, j) => {
  const id = ++seq
  pending.set(id, (m) => (m.error ? j(new Error(`${method}: ${m.error.message}`)) : r(m.result)))
  ws.send(JSON.stringify({ id, method, params }))
})
await send('Runtime.enable')
await send('Page.enable')
await send('Emulation.setLocaleOverride', { locale: 'en-US' })

async function shot(name, path, { dark = false, width = 1280, height = 800, wait = 1500 } = {}) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] })
  // The theme toggle's choice is kept in localStorage: cleared, the page follows prefers-color-scheme.
  await send('Page.navigate', { url: `${base}/` })
  await sleep(300)
  await send('Runtime.evaluate', { expression: 'localStorage.clear()' })
  await send('Page.navigate', { url: base + path })
  await sleep(wait)
  // The made-up clones live in a temp folder whose path names this machine's user: shown as ~/code.
  const roots = [code, code.replaceAll('\\', '/'), realpathSync.native(code)]
  await send('Runtime.evaluate', {
    expression: `(() => { const roots = ${JSON.stringify(roots)}; const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      for (let n; (n = walk.nextNode());) for (const r of roots) if (n.nodeValue.includes(r)) n.nodeValue = n.nodeValue.replaceAll(r, '~/code').replaceAll('\\\\', '/') })()`,
  })
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(data, 'base64'))
  console.log(`[shots] ${name}.png`)
}

mkdirSync(OUT, { recursive: true })
try {
  await shot('home', '/', { dark: true, height: 900 })
  await shot('home-light', '/', { height: 900 })
  await shot('note', '/notes/projects/acme-shop/README.md', { dark: true, height: 900 })
  await shot('graph', '/graph', { dark: true, width: 1000, height: 640, wait: 3500 })
  await shot('todos', '/todos', { dark: true, height: 800 })
  await shot('projects', '/projects', { dark: true, height: 800 })
} finally {
  ws.close()
  chrome.kill()
  server.close()
  await sleep(500)
  try { rmSync(tmp, { recursive: true, force: true }) } catch {}
}
if (errors.length) {
  console.error(`[shots] page errors:\n${errors.join('\n')}`)
  process.exit(1)
}
process.exit(0)
