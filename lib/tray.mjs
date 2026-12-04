import { fileURLToPath } from 'node:url'
import { machineConfig } from './home.mjs'
import { start } from './proc.mjs'

const SCRIPT = fileURLToPath(new URL('./tray.ps1', import.meta.url))

const ago = (at, now) => {
  const min = Math.round((now - at) / 60_000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  return min < 1440 ? `${Math.round(min / 60)} h ago` : `${Math.round(min / 1440)} d ago`
}

/**
 * What the tray shows for the scheduler's jobs and Remote Control: its icon, tooltip (Windows caps it at 63
 * characters), status line, menu. Remote Control stopped for good counts as a failure.
 */
export function trayState(jobs, now = Date.now(), remote = null) {
  const running = jobs.find((j) => j.state === 'running')
  const failed = jobs.find((j) => j.ok === false)
  const remoteFailed = remote?.status === 'failed'
  const sync = jobs.find((j) => j.id === 'sync')
  let status = 'Running'
  if (running) status = `${running.title}...`
  else if (failed) status = `${failed.title} failed${failed.summary ? `: ${failed.summary}` : ''}`
  else if (remoteFailed) status = `Remote Control stopped: ${remote.lastError}`
  else if (sync?.lastRun) status = `Synced ${ago(sync.lastRun, now)}`
  return {
    type: 'state',
    icon: running ? 'busy' : failed || remoteFailed ? 'error' : 'idle',
    tip: `brain: ${status}`.slice(0, 63),
    status: status.slice(0, 120),
    jobs: jobs.map((j) => ({ id: j.id, title: j.title, running: j.state !== 'idle' })),
  }
}

/** A notification for a job that just finished: a failure after a success (not every failed retry), or a tidying. */
export function trayNotice(before, after) {
  for (const job of after) {
    const old = before.find((j) => j.id === job.id)
    if (!old || old.state === 'idle' || job.state !== 'idle') continue
    if (job.ok === false && old.ok !== false) return { type: 'notify', error: true, title: `${job.title} failed`, text: job.summary || 'Its log is in the viewer.' }
    if (job.ok && job.id === 'garden') return { type: 'notify', error: false, title: 'Brain tidied', text: job.summary || 'The report is on the home page.' }
  }
  return null
}

/**
 * The tray icon of the daemon at `url`, a child of the daemon fed on stdin; null where there is none (Windows only
 * for now: PowerShell draws it, nothing to install) or when `tray` is false in the machine config.
 */
export function startTray(url, { log, platform = process.platform } = {}) {
  if (platform !== 'win32' || machineConfig().tray === false) return null
  const child = start('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA', '-File', SCRIPT, '-Url', url], {
    stdio: ['pipe', 'ignore', 'pipe'],
  })
  let stopped = false
  let jobs = []
  let remote = null
  child.on('error', (error) => log(`tray: ${error.message}`))
  child.stderr.on('data', (chunk) => log(`tray: ${String(chunk).trim()}`))
  child.on('exit', (code) => !stopped && log(`tray exited (code ${code})`))
  child.stdin.on('error', () => {})
  const send = (message) => child.stdin.writable && child.stdin.write(`${JSON.stringify(message)}\n`)
  // "Synced 3 min ago" ages: the state is sent again each minute.
  const timer = setInterval(() => send(trayState(jobs, Date.now(), remote)), 60_000)
  timer.unref()
  log(`tray started (PID ${child.pid})`)
  return {
    update(next) {
      const notice = trayNotice(jobs, next)
      jobs = next
      send(trayState(jobs, Date.now(), remote))
      if (notice) send(notice)
    },
    remote(next) {
      const nowFailed = next.status === 'failed' && remote?.status !== 'failed'
      remote = next
      send(trayState(jobs, Date.now(), remote))
      if (nowFailed) send({ type: 'notify', error: true, title: 'Remote Control stopped', text: (next.fix || next.lastError || 'brain daemon status').slice(0, 250) })
    },
    stop() {
      stopped = true
      clearInterval(timer)
      child.stdin.end()
    },
  }
}
