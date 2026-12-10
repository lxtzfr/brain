import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { machineConfig, setMachineConfig } from '../lib/home.mjs'
import { BACKOFF, createRemoteControl, describeRemote, fatalFailure, nextDelay, remoteArgs, remoteConfig, remoteLog, remoteUrl, trustKey } from '../lib/remote.mjs'
import { brainDaemon } from '../lib/daemon.mjs'
import { createApp } from '../lib/server.mjs'
import { trayState } from '../lib/tray.mjs'

process.env.BRAIN_CACHE_DIR = mkdtempSync(join(tmpdir(), 'brain-cache-'))
// The machine's porlocal registry names its installed daemon: read from here, this clone's would be a dev instance.
process.env.PORLOCAL_HOME = mkdtempSync(join(tmpdir(), 'brain-porlocal-'))
process.env.BRAIN_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'brain-config-'))
const home = mkdtempSync(join(tmpdir(), 'brain-remote-'))

// A stand-in for `claude remote-control`: records how it was started, prints what a test says, exits when killed.
function fakeClaude() {
  const started = []
  const launch = (file, argv, options) => {
    const proc = new EventEmitter()
    Object.assign(proc, { pid: 1000 + started.length, exitCode: null, signalCode: null, stdout: new EventEmitter(), stderr: new EventEmitter() })
    proc.kill = (signal) => {
      proc.signalCode = signal
      proc.emit('exit', null, signal)
    }
    proc.exit = (code) => {
      proc.exitCode = code
      proc.emit('exit', code, null)
    }
    started.push({ file, argv, options, proc })
    return proc
  }
  return { started, launch, last: () => started.at(-1).proc }
}

function supervisor(over = {}) {
  const claude = fakeClaude()
  let config = { enabled: true, name: 'brain', spawn: 'worktree' }
  let clock = 1_000_000
  const remote = createRemoteControl(home, {
    find: () => '/usr/bin/claude',
    launch: claude.launch,
    config: () => config,
    now: () => clock,
    platform: 'linux',
    ...over,
  })
  return { remote, claude, setConfig: (c) => (config = { ...config, ...c }), tick: (ms) => (clock += ms) }
}

test('remote config: off by default, named brain, a worktree per session', () => {
  assert.deepEqual(remoteConfig({}), { enabled: false, name: 'brain', spawn: 'worktree' })
  assert.deepEqual(remoteArgs(remoteConfig({ remoteControl: { name: 'acme' } })), ['remote-control', '--name', 'acme', '--spawn', 'worktree'])
})

test('setMachineConfig keeps the other keys, reads a BOM, never overwrites a file it cannot parse', () => {
  const file = join(process.env.BRAIN_CONFIG_DIR, 'config.json')
  writeFileSync(file, '\uFEFF{"port": 3300}')
  assert.equal(machineConfig().port, 3300)
  setMachineConfig('remoteControl', { enabled: true })
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf-8')), { port: 3300, remoteControl: { enabled: true } })
  writeFileSync(file, '{ broken')
  assert.throws(() => setMachineConfig('remoteControl', { enabled: false }), /not valid JSON/)
  assert.equal(readFileSync(file, 'utf-8'), '{ broken')
  writeFileSync(file, '{}')
})

test('backoff: 5 s, doubling to 10 min, back to 5 s after a run that stayed up', () => {
  assert.equal(nextDelay(0, 0), BACKOFF.first)
  assert.equal(nextDelay(5_000, 1_000), 10_000)
  assert.equal(nextDelay(BACKOFF.max, 1_000), BACKOFF.max)
  assert.equal(nextDelay(320_000, 1_000), BACKOFF.max)
  assert.equal(nextDelay(BACKOFF.max, BACKOFF.stable), BACKOFF.first)
})

test('the claude.ai/code address is read from the output, colours and links stripped', () => {
  assert.equal(remoteUrl('\x1b[1mOpen\x1b[0m https://claude.ai/code?environment=env_abc123\x1b[0m\n'), 'https://claude.ai/code?environment=env_abc123')
  assert.equal(remoteUrl('see (https://claude.ai/code/session_01X).'), 'https://claude.ai/code/session_01X')
  assert.equal(remoteUrl('connecting...'), null)
})

test('failures retrying cannot fix: untrusted folder (drive letter upper-case), disabled, logged out', () => {
  assert.equal(trustKey('c:\\Users\\me\\brain', 'win32'), 'C:/Users/me/brain')
  assert.equal(trustKey('/home/me/brain', 'linux'), '/home/me/brain')
  const trust = fatalFailure('Error: Workspace not trusted. Run claude here first.', 'c:\\Users\\me\\brain', 'win32')
  assert.equal(trust.error, 'workspace not trusted')
  assert.match(trust.fix, /projects\["C:\/Users\/me\/brain"\]\.hasTrustDialogAccepted/)
  assert.match(fatalFailure('Remote Control is disabled by your organization', home).error, /disabled/)
  assert.match(fatalFailure('Not logged in. Please run /login', home).error, /not logged in/)
  assert.equal(fatalFailure('Network error, retrying', home), null)
})

test('supervisor: starts claude remote-control in the brain, its output in the log, its address in the state', () => {
  const changes = []
  const { remote, claude } = supervisor({ onChange: (s) => changes.push(s.status) })
  assert.equal(remote.apply().status, 'running')
  const [{ file, argv, options }] = claude.started
  assert.equal(file, '/usr/bin/claude')
  assert.deepEqual(argv, ['remote-control', '--name', 'brain', '--spawn', 'worktree'])
  assert.equal(options.cwd, home)
  assert.equal(options.env.CLAUDECODE, undefined)
  claude.last().stdout.emit('data', Buffer.from('Ready: https://claude.ai/code?environment=env_1\n'))
  assert.equal(remote.state().url, 'https://claude.ai/code?environment=env_1')
  assert.equal(remote.state().pid, 1000)
  assert.match(readFileSync(remoteLog(), 'utf-8'), /env_1/)
  remote.apply()
  assert.equal(claude.started.length, 1, 'already running: not started twice')
  remote.stop()
  assert.ok(changes.includes('running'))
})

test('supervisor: an exit is retried with the backoff; turned off, it stops and stays off', () => {
  const { remote, claude, setConfig, tick } = supervisor()
  remote.apply()
  claude.last().stderr.emit('data', 'connection lost\n')
  tick(1_000)
  claude.last().exit(1)
  const state = remote.state()
  assert.equal(state.status, 'restarting')
  assert.equal(state.restarts, 1)
  assert.equal(state.retryAt, 1_001_000 + BACKOFF.first)
  assert.match(state.lastError, /exited with 1: connection lost/)
  setConfig({ enabled: false })
  assert.equal(remote.apply().status, 'off')
  assert.equal(claude.started.length, 1)
  remote.stop()
})

test('supervisor: an untrusted folder stops it for good (no retry) until it is turned on again', () => {
  const { remote, claude } = supervisor()
  remote.apply()
  claude.last().stderr.emit('data', 'Workspace not trusted\n')
  const state = remote.state()
  assert.equal(state.status, 'failed')
  assert.equal(state.retryAt, null)
  assert.match(state.fix, /accept the trust dialog/)
  assert.equal(claude.last().signalCode, 'SIGTERM')
  assert.equal(remote.apply().status, 'running', 'turned on again: one more try')
  assert.equal(claude.started.length, 2)
  remote.stop()
})

test('supervisor: claude not on the PATH is reported, never looped', () => {
  const { remote, claude } = supervisor({ find: () => null })
  const state = remote.apply()
  assert.equal(state.status, 'failed')
  assert.match(state.lastError, /not on the PATH/)
  assert.equal(claude.started.length, 0)
})

test('status lines and the tray say when it stopped and how to fix it', () => {
  const config = remoteConfig({})
  assert.deepEqual(describeRemote(null, { config }), ['remote control: off (`brain daemon remote on`)'])
  const running = { status: 'running', pid: 7, url: 'https://claude.ai/code?environment=env_1', log: 'x.log' }
  assert.match(describeRemote(running, { config })[0], /running \(PID 7, "brain"\) https:\/\/claude\.ai/)
  const failed = { status: 'failed', lastError: 'workspace not trusted', fix: 'run claude', log: 'x.log' }
  assert.deepEqual(describeRemote(failed, { config }).slice(0, 2), ['remote control: STOPPED: workspace not trusted', '  fix: run claude'])
  const restarting = { status: 'restarting', retryAt: 20_000, restarts: 2, lastError: 'exited with 1', log: 'x.log' }
  assert.match(describeRemote(restarting, { config, now: 10_000 })[0], /restarting in 10 s/)
  const tray = trayState([], Date.now(), failed)
  assert.equal(tray.state, 'error')
  assert.equal(tray.status, 'Remote Control stopped: workspace not trusted')
  assert.equal(trayState([], Date.now(), running).state, 'idle')
  assert.ok(existsSync(remoteLog()))
})

test('daemon API: GET /api/remote is its state; POST turns it on / off in the machine config, or restarts it', async () => {
  const { remote, claude } = supervisor({ config: remoteConfig })
  const server = createServer(createApp(home, { remote, webDir: home, daemon: brainDaemon(home) }).handler)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  process.env.BRAIN_PORT = String(server.address().port)
  const base = `http://127.0.0.1:${server.address().port}`
  const post = async (body) => {
    const res = await fetch(`${base}/api/remote`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    return { status: res.status, body: await res.json() }
  }
  try {
    assert.equal((await (await fetch(`${base}/api/remote`)).json()).status, 'off')
    const on = await post({ enabled: true })
    assert.equal(on.body.status, 'running')
    assert.equal(machineConfig().remoteControl.enabled, true)
    assert.equal((await post({ restart: true })).body.pid, 1001)
    assert.equal(claude.started.length, 2)
    assert.equal(claude.started[0].proc.signalCode, 'SIGTERM', 'the old one stopped first')
    assert.equal((await post({ enabled: 'yes' })).status, 400)
    assert.equal((await post({ enabled: false })).body.status, 'off')
    assert.equal(machineConfig().remoteControl.enabled, false)
  } finally {
    remote.stop()
    server.close()
  }
})

test('supervisor: the log keeps one copy of a redrawn screen, without ANSI', () => {
  const { remote, claude } = supervisor()
  remote.apply()
  const screen = '\x1b[2J\x1b[HCapacity: 0/32\r\n\x1b[2mspace to show QR code\x1b[0m\r\n'
  for (let i = 0; i < 20; i++) claude.last().stdout.emit('data', Buffer.from(screen))
  const text = readFileSync(remoteLog(), 'utf-8')
  assert.equal(text.split('Capacity: 0/32').length - 1, 1)
  assert.ok(!text.includes('\x1b'))
  remote.stop()
})
