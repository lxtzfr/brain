import { machineConfig } from './home.mjs'

// What brain's tray icon shows and adds to the daemon module's base menu (Open brain, Open log, Restart, Stop).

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
// The module's base item that opens the viewer: a balloon's click goes there too.
const OPEN = 'daemon:open'

const ago = (at, now) => {
  const min = Math.round((now - at) / 60_000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  return min < 1440 ? `${Math.round(min / 60)} h ago` : `${Math.round(min / 1440)} d ago`
}

/**
 * What the tray shows for the scheduler's jobs and Remote Control: its state (icon), status line (the tooltip's
 * too), and brain's items (a job's id is `job:<id>`). Remote Control stopped for good counts as a failure.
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
    status,
    items: jobs.map((j) => {
      const busy = j.state !== 'idle'
      return { id: `job:${j.id}`, label: busy ? `${j.title}: running` : `${j.title} now`, enabled: !busy }
    }),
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
    if (job.ok === false && old.ok !== false) return { title: `${job.title} failed`, text: job.summary || 'Its log is in the viewer.', level: 'error', id: OPEN }
    if (job.ok && job.id === 'garden') return { title: 'Brain tidied', text: job.summary || 'The report is on the home page.', level: 'info', id: OPEN }
  }
  return null
}

/**
 * Brain's part of the daemon's tray: `options` for `daemon.ready` (none when `tray` is false in the machine config),
 * then `update(jobs)` and `remote(state)` as they change. `runJob(id)`: false when unknown or already running.
 */
export function brainTray(daemon, { runJob }) {
  let jobs = []
  let remote = null
  const show = () => daemon.tray.show(trayState(jobs, Date.now(), remote))
  // "Synced 3 min ago" ages: the state is sent again each minute (an unchanged one is skipped).
  const timer = setInterval(show, 60_000)
  timer.unref()
  const onClick = (id) => {
    const job = id.startsWith('job:') ? id.slice(4) : null
    if (job === null) throw new Error(`unknown tray item ${id}`)
    if (!runJob(job)) daemon.tray.notify({ title: 'brain', text: `job ${job} is unknown or already running`, level: 'error' })
  }
  return {
    options: machineConfig().tray === false ? undefined : { glyph: BRAIN_GLYPH, colors: BRAIN_COLORS, page: true, onClick },
    update(next) {
      const notice = trayNotice(jobs, next)
      jobs = next
      show()
      if (notice) daemon.tray.notify(notice)
    },
    remote(next) {
      const nowFailed = next.status === 'failed' && remote?.status !== 'failed'
      remote = next
      show()
      if (nowFailed) daemon.tray.notify({ title: 'Remote Control stopped', text: (next.fix || next.lastError || 'brain daemon status').slice(0, 250), level: 'error', id: OPEN })
    },
    stop: () => clearInterval(timer),
  }
}
