import { startTray as startTrayHost } from '../src/my-stack/daemon/tray.mjs'
import { machineConfig } from './home.mjs'

// The viewer's logo: Tabler's "brain" outline (24 units, MIT).
export const BRAIN_GLYPH = [
  'M15.5 13a3.5 3.5 0 0 0 -3.5 3.5v1a3.5 3.5 0 0 0 7 0v-1.8',
  'M8.5 13a3.5 3.5 0 0 1 3.5 3.5v1a3.5 3.5 0 0 1 -7 0v-1.8',
  'M17.5 16a3.5 3.5 0 0 0 0 -7h-.5',
  'M19 9.3v-2.8a3.5 3.5 0 0 0 -7 0',
  'M6.5 16a3.5 3.5 0 0 1 0 -7h.5',
  'M5 9.3v-2.8a3.5 3.5 0 0 1 7 0v10',
]
// The viewer's gradient when all is well; busy (amber), error (red) are the module's defaults.
export const BRAIN_COLORS = { idle: ['#4f63e6', '#ae3ec9'] }

const ago = (at, now) => {
  const min = Math.round((now - at) / 60_000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  return min < 1440 ? `${Math.round(min / 60)} h ago` : `${Math.round(min / 1440)} d ago`
}

/**
 * What the tray shows for the scheduler's jobs and Remote Control: its state (icon), tooltip (Windows caps it at 63
 * characters), status line, menu (a job's item id is `job:<id>`). Remote Control stopped for good counts as a failure.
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
    state: running ? 'busy' : failed || remoteFailed ? 'error' : 'idle',
    tooltip: `brain: ${status}`.slice(0, 63),
    status: status.slice(0, 120),
    items: [
      { id: 'open', label: 'Open brain', bold: true },
      ...jobs.map((j) => {
        const busy = j.state !== 'idle'
        return { id: `job:${j.id}`, label: busy ? `${j.title}: running` : `${j.title} now`, enabled: !busy }
      }),
      '-',
      { id: 'stop', label: 'Stop the daemon' },
    ],
    defaultId: 'open',
  }
}

/**
 * A notification for a job that just finished: a failure after a success (not every failed retry), or a tidying. A
 * click on it opens the viewer.
 */
export function trayNotice(before, after) {
  for (const job of after) {
    const old = before.find((j) => j.id === job.id)
    if (!old || old.state === 'idle' || job.state !== 'idle') continue
    if (job.ok === false && old.ok !== false) return { title: `${job.title} failed`, text: job.summary || 'Its log is in the viewer.', level: 'error', id: 'open' }
    if (job.ok && job.id === 'garden') return { title: 'Brain tidied', text: job.summary || 'The report is on the home page.', level: 'info', id: 'open' }
  }
  return null
}

/**
 * The daemon's tray icon, on the shared tray host; null where there is none (Windows only for now: PowerShell draws
 * it, nothing to install) or when `tray` is false in the machine config. `onClick(id)`: `open`, `stop`, `job:<id>`.
 */
export function startTray({ log, onClick, platform = process.platform }) {
  if (platform !== 'win32' || machineConfig().tray === false) return null
  const tray = startTrayHost({ name: 'brain', glyph: BRAIN_GLYPH, colors: BRAIN_COLORS, onClick, log })
  if (!tray) return null
  let jobs = []
  let remote = null
  const show = () => tray.show(trayState(jobs, Date.now(), remote))
  // "Synced 3 min ago" ages: the state is sent again each minute (the host skips an unchanged one).
  const timer = setInterval(show, 60_000)
  timer.unref()
  return {
    update(next) {
      const notice = trayNotice(jobs, next)
      jobs = next
      show()
      if (notice) tray.notify(notice)
    },
    remote(next) {
      const nowFailed = next.status === 'failed' && remote?.status !== 'failed'
      remote = next
      show()
      if (nowFailed) tray.notify({ title: 'Remote Control stopped', text: (next.fix || next.lastError || 'brain daemon status').slice(0, 250), level: 'error', id: 'open' })
    },
    notify: (notice) => tray.notify(notice),
    stop() {
      clearInterval(timer)
      tray.stop()
    },
  }
}
