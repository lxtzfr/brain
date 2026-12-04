import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { brainDaemon } from '../lib/daemon.mjs'
import { writeManifest } from '../lib/home.mjs'
import { linkGraph, linkResolver, rewriteLinks } from '../lib/links.mjs'
import { pkg } from '../lib/package.mjs'
import { createApp } from '../lib/server.mjs'

process.env.BRAIN_CACHE_DIR = mkdtempSync(join(tmpdir(), 'brain-cache-'))

const home = mkdtempSync(join(tmpdir(), 'brain-server-'))
const webDir = mkdtempSync(join(tmpdir(), 'brain-web-'))
let server
let base

function write(rel, text) {
  mkdirSync(join(home, rel, '..'), { recursive: true })
  writeFileSync(join(home, rel), text)
}

before(async () => {
  writeManifest(home, { brain: pkg.version, files: {} })
  execFileSync('git', ['init', '-q'], { cwd: home })
  write('notes/proxmox.md', '---\nsummary: Homelab on Proxmox\n---\n# Proxmox\n\nSee [[acme]], [[nope]] and `[[acme]]`.\n')
  write('projects/acme/README.md', '---\nsummary: Acme app\ntype: project\n---\n# Acme\n\nRuns on [proxmox](../../notes/proxmox.md).\n')
  writeFileSync(join(webDir, '_shell.html'), '<html>shell</html>')
  mkdirSync(join(webDir, 'assets'))
  writeFileSync(join(webDir, 'assets', 'app-1.js'), 'console.log(1)')
  server = createServer(createApp(home, { webDir }).handler)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${server.address().port}`
})

after(() => server.close())

const get = async (path, headers = {}) => {
  const res = await fetch(`${base}${path}`, { headers })
  return { status: res.status, type: res.headers.get('content-type'), body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() }
}
const post = async (path, body, type = 'application/json') => {
  const res = await fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': type }, body: typeof body === 'string' ? body : JSON.stringify(body) })
  return { status: res.status, body: await res.json() }
}

test('a note: its links pointing at the viewer, broken ones marked, code untouched, backlinks, no repeated title', async () => {
  const { status, body } = await get('/api/note?rel=notes/proxmox.md')
  assert.equal(status, 200)
  assert.equal(body.body, 'See [acme](/notes/projects/acme/README.md), [nope](#broken) and `[[acme]]`.\n')
  assert.deepEqual(body.backlinks.map((b) => b.rel), ['projects/acme/README.md'])
  assert.equal((await get('/api/note?rel=../secret.md')).status, 404)
})

test('graph, search, notes list', async () => {
  const graph = (await get('/api/graph')).body
  assert.deepEqual(graph.links, [
    { source: 'notes/proxmox.md', target: 'projects/acme/README.md' },
    { source: 'projects/acme/README.md', target: 'notes/proxmox.md' },
  ])
  assert.equal((await get('/api/search?q=homelab')).body[0].rel, 'notes/proxmox.md')
  assert.deepEqual((await get('/api/notes')).body.map((n) => n.rel), ['notes/proxmox.md', 'projects/acme/README.md'])
})

test('local only: another Host is refused, a POST must be JSON', async () => {
  // fetch drops a Host header: a raw request sets it, as a DNS-rebinding page would.
  const status = await new Promise((resolve) => {
    request(`${base}/api/health`, { headers: { host: 'evil.example.com' } }, (res) => resolve(res.statusCode)).end()
  })
  assert.equal(status, 403)
  assert.equal((await post('/api/capture', 'text=x', 'application/x-www-form-urlencoded')).status, 415)
})

test('capture from the viewer: saved in the inbox and committed', async () => {
  const { status, body } = await post('/api/capture', { text: 'try the viewer' })
  assert.equal(status, 200)
  assert.match(body.rel, /^notes\/inbox\/\d{4}-\d{2}-\d{2}\.md$/)
  assert.match(execFileSync('git', ['log', '--oneline', '-1'], { cwd: home, encoding: 'utf-8' }), /brain: capture/)
  assert.equal((await post('/api/capture', { text: `token ghp_${'a'.repeat(36)}` })).status, 400)
})

test('the viewer: files, the SPA shell for any other path, never outside its folder', async () => {
  assert.equal((await get('/assets/app-1.js')).body, 'console.log(1)')
  assert.equal((await get('/notes/notes/proxmox.md')).body, '<html>shell</html>')
  assert.equal((await get('/..%2f..%2fetc%2fpasswd')).body, '<html>shell</html>')
})

test('rewriteLinks and linkGraph on their own', () => {
  const resolve = linkResolver(home, ['notes/a.md', 'notes/proxmox.md'])
  assert.equal(rewriteLinks('[[a|the A]] [p](proxmox.md#x) [w](https://e.com/x.md)', 'notes/x.md', resolve), '[the A](/notes/notes/a.md) [p](/notes/notes/proxmox.md) [w](https://e.com/x.md)')
  const notes = [{ rel: 'notes/a.md', title: 'A', body: '[[a]] [[b c]] [[b c]]' }, { rel: 'notes/b c.md', title: 'B', body: '' }]
  assert.deepEqual(linkGraph(home, notes).links, [{ source: 'notes/a.md', target: 'notes/b c.md' }])
})

test('a [[slug]] link finds a note of its own folder first, then anywhere', () => {
  const resolve = linkResolver(home, ['projects/acme/README.md', 'projects/acme/viewer.md', 'projects/beta/README.md', 'projects/beta/viewer.md'])
  const wiki = (target) => ({ kind: 'wiki', target })
  assert.equal(resolve('projects/beta/README.md', wiki('viewer')), 'projects/beta/viewer.md')
  assert.equal(resolve('projects/acme/viewer.md', wiki('viewer')), 'projects/acme/viewer.md')
  assert.equal(resolve('notes/x.md', wiki('projects/beta/viewer')), 'projects/beta/viewer.md')
  assert.equal(resolve('notes/x.md', wiki('beta')), 'projects/beta/README.md')
})

test('activity: the latest commits, newest first, with the notes they touched', async () => {
  const commit = (msg) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', msg], { cwd: home })
  execFileSync('git', ['add', 'notes'], { cwd: home })
  commit('brain: capture')
  execFileSync('git', ['add', 'projects'], { cwd: home })
  commit('brain: save')
  const list = (await get('/api/activity?limit=1')).body
  assert.equal(list.length, 1)
  assert.equal(list[0].subject, 'brain: save')
  assert.deepEqual(list[0].files, ['projects/acme/README.md'])
  assert.ok(Math.abs(list[0].at - Date.now()) < 60_000)
})

test('the daemon: health and shutdown from the daemon module, behind the Host and JSON checks', async () => {
  let stopped = 0
  const daemon = { ...brainDaemon(home), shutdown: () => ({ ok: true, pid: ++stopped }) }
  const own = createServer(createApp(home, { webDir, daemon }).handler)
  await new Promise((resolve) => own.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${own.address().port}`
  try {
    const health = await (await fetch(`${url}/api/health`)).json()
    assert.equal(health.name, 'brain')
    assert.equal(health.version, pkg.version)
    assert.equal(health.home, home)
    assert.equal(health.pid, process.pid)
    assert.equal((await fetch(`${url}/api/shutdown`, { method: 'POST', body: '{}' })).status, 415)
    assert.equal(stopped, 0)
    assert.equal((await fetch(`${url}/api/shutdown`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 200)
    assert.equal(stopped, 1)
  } finally {
    own.close()
  }
  assert.equal((await post('/api/shutdown', {})).status, 409, 'not the daemon: nothing to stop')
})
