import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { brainDaemon } from '../lib/daemon.mjs'
import { readLearnState } from '../lib/learn-state.mjs'
import { writeManifest } from '../lib/home.mjs'
import { sessionHint } from '../lib/hook.mjs'
import { pkg } from '../lib/package.mjs'
import { createScheduler, nextRun } from '../lib/scheduler.mjs'
import { takeUnreadReport, writeReport } from '../lib/status.mjs'

process.env.BRAIN_CACHE_DIR = mkdtempSync(join(tmpdir(), 'brain-cache-'))
// The machine's porlocal registry names its installed daemon: read from here, this clone's would be a dev instance.
process.env.PORLOCAL_HOME = mkdtempSync(join(tmpdir(), 'brain-porlocal-'))
process.env.BRAIN_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'brain-config-'))
const schedule = (value) => writeFileSync(join(process.env.BRAIN_CONFIG_DIR, 'config.json'), JSON.stringify({ schedule: value }))

function brain(config = {}) {
  const home = mkdtempSync(join(tmpdir(), 'brain-jobs-'))
  writeManifest(home, { brain: pkg.version, files: {} })
  writeFileSync(join(home, '.brain', 'config.json'), JSON.stringify(config))
  execFileSync('git', ['init', '-q'], { cwd: home })
  return home
}

const at = (text) => new Date(text).getTime()

test('nextRun: every N minutes after the last run, at once the first time', () => {
  assert.equal(nextRun({ every: 15 }, null, 1000), 1000)
  assert.equal(nextRun({ every: 15 }, at('2026-01-01T10:00'), 0), at('2026-01-01T10:15'))
})

test('nextRun: daily, the first time after the last run; a night missed asleep runs on waking', () => {
  assert.equal(nextRun({ at: '03:00' }, at('2026-01-01T03:05'), 0), at('2026-01-02T03:00'))
  // Started at 14:00, never ran: waits for tomorrow 03:00 rather than running at once.
  assert.equal(nextRun({ at: '03:00' }, null, at('2026-01-01T14:00')), at('2026-01-02T03:00'))
  assert.equal(nextRun({ at: '03:00' }, null, at('2026-01-01T01:00')), at('2026-01-01T03:00'))
})

test('the jobs follow this machine\'s schedule; 0 / false turns one off', () => {
  schedule({ sync: 0, learn: 0, garden: false })
  const scheduler = createScheduler(brain(), { tick: 3_600_000 })
  assert.deepEqual(scheduler.list(), [])
  scheduler.stop()
})

test('by default the learning runs before the tidying, which files what it found; it starts when the daemon does', () => {
  schedule({})
  const before = Date.now()
  const scheduler = createScheduler(brain(), { tick: 3_600_000 })
  const [sync, learn, garden] = scheduler.list()
  scheduler.stop()
  assert.deepEqual([sync.id, learn.id, garden.id], ['sync', 'learn', 'garden'])
  assert.ok(learn.nextRun < garden.nextRun)
  const { startedAt } = readLearnState()
  assert.ok(Date.parse(startedAt) >= before, 'no backlog: sessions before this moment are not read')
  createScheduler(brain(), { tick: 3_600_000 }).stop()
  assert.equal(readLearnState().startedAt, startedAt, 'a restart keeps the start')
})

test('sync job: runs at once, saves the brain, records how it went and its log', async () => {
  schedule({ sync: 15, learn: 0, garden: false })
  const home = brain()
  writeFileSync(join(home, 'note.md'), '# A note\n')
  const changes = []
  const scheduler = createScheduler(home, { tick: 3_600_000, onChange: (jobs) => changes.push(jobs[0].state) })
  await new Promise((resolve) => setTimeout(resolve, 50))
  await scheduler.idle()
  const [job] = scheduler.list()
  scheduler.stop()
  assert.equal(job.ok, true, job.summary)
  assert.match(job.summary, /saved/)
  assert.ok(changes.includes('running') && changes.at(-1) === 'idle')
  assert.match(execFileSync('git', ['log', '--oneline'], { cwd: home, encoding: 'utf-8' }), /brain: save/)
  assert.match(scheduler.logOf('sync'), /Pull and save/)
})

test('a dev daemon runs no job on time (they push the brain), only when asked', async () => {
  schedule({ sync: 1, learn: 0, garden: false })
  const home = brain({ autoPush: false })
  const cache = process.env.BRAIN_CACHE_DIR
  process.env.BRAIN_CACHE_DIR = mkdtempSync(join(tmpdir(), 'brain-cache-dev-'))
  const scheduler = createScheduler(home, { tick: 10, auto: false })
  process.env.BRAIN_CACHE_DIR = cache
  const before = scheduler.list()[0].lastRun
  assert.equal(before, null, 'never ran: due at once')
  await new Promise((resolve) => setTimeout(resolve, 50))
  const [sync] = scheduler.list()
  assert.equal(sync.state, 'idle')
  assert.equal(sync.lastRun, before, 'due, yet not run')
  assert.match(sync.schedule, /off in dev/)
  assert.equal(scheduler.run('sync'), true)
  await scheduler.idle()
  assert.notEqual(scheduler.list()[0].lastRun, before)
  scheduler.stop()
})

test('garden job: skipped when no agent of the brain runs unattended', async () => {
  schedule({ sync: 0, learn: 0, garden: '03:00' })
  const scheduler = createScheduler(brain({ agents: [] }), { tick: 3_600_000 })
  assert.ok(scheduler.run('garden'))
  assert.equal(scheduler.run('garden'), false) // already queued
  await scheduler.idle()
  const [job] = scheduler.list()
  scheduler.stop()
  assert.match(job.summary, /skipped: no agent/)
})

test('a tidying report reaches one session start, once; a job\'s own agent gets no chores', async () => {
  const home = brain()
  writeReport(home, 'Filed 3 items. Question: archive old-project?')
  assert.equal(takeUnreadReport(home), `.brain/reports/${readdirSync(join(home, '.brain', 'reports'))[0]}`)
  assert.equal(takeUnreadReport(home), null)
  writeReport(home, 'Second run', new Date(Date.now() + 86_400_000))
  process.env.BRAIN_JOB = 'garden'
  assert.equal(await sessionHint({ cwd: home }, { checkUpdate: false }), '')
  delete process.env.BRAIN_JOB
  assert.match(await sessionHint({ cwd: home }, { checkUpdate: false }), /scheduled tidying left a report/)
})

test('autostart: the login items brain always had (file names, LaunchAgent label), running this CLI', () => {
  const { autostart } = brainDaemon(brain())
  const at = { userHome: mkdtempSync(join(tmpdir(), 'brain-user-')), appData: mkdtempSync(join(tmpdir(), 'brain-appdata-')) }
  const win = autostart.entry({ ...at, platform: 'win32' })
  assert.match(win.file, /Startup[\\/]brain-daemon\.vbs$/)
  assert.match(win.content, /bin[\\/]brain\.mjs"" ""daemon"" ""start""", 0, False/)
  assert.doesNotMatch(win.content, /CurrentDirectory/, 'at login, `daemon start` finds the brain this machine remembers')
  const mac = autostart.entry({ ...at, platform: 'darwin' })
  assert.match(mac.file, /LaunchAgents[\\/]com\.github\.lxtzfr\.brain\.plist$/)
  assert.match(mac.content, /<string>daemon<\/string><string>run<\/string>/)
  const linux = autostart.entry({ ...at, platform: 'linux' })
  assert.match(linux.file, /systemd[\\/]user[\\/]brain\.service$/)
  assert.match(linux.content, /ExecStart=".+" ".+brain\.mjs" "daemon" "run"/)
})

