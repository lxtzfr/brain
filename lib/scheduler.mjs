import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { headlessAgent } from './agents.mjs'
import { pull, pushNow, readConfig } from './backup.mjs'
import { commitPaths } from './commit.mjs'
import { cacheDir, machineConfig } from './home.mjs'
import { gardenPlan, markGardened, planHasWork } from './garden.mjs'
import { startLearning } from './learn-state.mjs'
import { loadNotes } from './notes.mjs'
import { readState, status, writeReport, writeState } from './status.mjs'
import { runToEnd } from './proc.mjs'

// Per machine (`schedule` in ~/.config/brain/config.json): minutes between pull-and-save runs, the learning's and the
// tidying's times (0 or false turns a job off; learning first: the tidying files what it found), and their models: the
// plan does the tidying's searching, filing needs no larger one; extracting facts needs the smallest. `learnBudget`:
// characters of sessions sent to the model per run (~4 per token), the rest waits for the next run.
export const SCHEDULE_DEFAULTS = { sync: 15, learn: '02:30', learnModel: 'haiku', learnBudget: 400_000, garden: '03:00', gardenModel: 'sonnet' }
const MINUTE = 60_000
const TICK = 30_000
// Another machine's tidying older than this crashed or lost its network: this one may tidy.
const LOCK_MS = 3 * 60 * MINUTE
const CLI = fileURLToPath(new URL('../bin/brain.mjs', import.meta.url))

export const scheduleConfig = () => ({ ...SCHEDULE_DEFAULTS, ...(machineConfig().schedule ?? {}) })

/**
 * When a job runs next (ms): `every` minutes after its last run, at once when it never ran; or daily at `at` (HH:MM),
 * the first one after the last run, so a run missed while the machine slept happens on waking. A daily job that never
 * ran waits for its first time after the daemon started.
 */
export function nextRun(when, lastRun, startedAt) {
  if (when.every) return lastRun ? lastRun + when.every * MINUTE : startedAt
  const [hours, minutes] = String(when.at).split(':').map(Number)
  const after = new Date(lastRun ?? startedAt)
  const next = new Date(after)
  next.setHours(hours, minutes || 0, 0, 0)
  if (next <= after) next.setDate(next.getDate() + 1)
  return next.getTime()
}

function jobsFor(home, config = scheduleConfig()) {
  const jobs = []
  if (config.sync) {
    jobs.push({
      id: 'sync',
      title: 'Pull and save',
      schedule: `every ${config.sync} min`,
      when: { every: Number(config.sync) },
      run: (ctx) => commandJob(ctx, process.execPath, [CLI, 'backup', '--pull']),
    })
  }
  if (config.learn) {
    jobs.push({
      id: 'learn',
      title: 'Learn from agent sessions',
      schedule: `daily at ${config.learn}`,
      when: { at: config.learn },
      run: (ctx) => commandJob(ctx, process.execPath, [CLI, 'learn']),
    })
  }
  if (config.garden) {
    jobs.push({
      id: 'garden',
      title: 'Tidy (brain-garden)',
      schedule: `daily at ${config.garden}, when due`,
      when: { at: config.garden },
      run: (ctx) => gardenJob(home, ctx),
    })
  }
  return jobs
}

async function commandJob(ctx, command, args) {
  const { code, output } = await runCommand(ctx, command, args)
  const last = output.trim().split('\n').at(-1)?.replace(/^\[brain\] /, '') ?? ''
  return { ok: code === 0, summary: last || (code === 0 ? 'done' : `exit ${code}`) }
}

const GARDEN_PROMPT = `Run the brain-garden skill now, whole. This is a scheduled run: no one is there to answer, so never wait for
the owner; their questions go in the report. Your last message is the report, kept for their next session: what was
filed, merged, removed and split, then the questions, in the owner's language.`

/**
 * The scheduled tidying: when it is due (or notes wait to be translated), a headless agent runs the brain-garden skill; its last message becomes the
 * report the next session relays. Only one machine tidies: the one whose lock (in .brain/state.json) reached the
 * remote first.
 */
async function gardenJob(home, ctx) {
  const agent = headlessAgent(readConfig(home), { model: scheduleConfig().gardenModel })
  if (!agent) return { ok: true, summary: 'skipped: no agent here can run it unattended (Claude Code)' }
  const pulled = pull(home)
  if (pulled.conflict) return { ok: false, summary: 'skipped: pulling hit a conflict (the next session resolves it)' }
  const notes = loadNotes(home)
  const { due, reasons } = status(home, notes)
  const plan = gardenPlan(home, notes)
  // Notes to translate make only the nightly run due: a few each night, never a background tidying at session start.
  if (!due && plan.translate.length) reasons.push(`${plan.translate.length} notes to translate`)
  if (!due && !plan.translate.length) return { ok: true, summary: 'not due' }
  // Due by the calendar alone, with nothing in the plan: recorded without starting an agent.
  if (!planHasWork(plan)) {
    markGardened(home, notes)
    commitPaths(home, ['.brain/state.json'], 'garden: nothing to tidy')
    return { ok: true, summary: 'nothing to tidy' }
  }
  const lock = takeGardenLock(home)
  if (!lock.ok) return { ok: true, summary: `skipped: ${lock.reason}` }
  ctx.write(`[brain] tidying (${reasons.join(', ')}) with ${agent.name}\n`)
  try {
    const { code, stdout } = await runCommand(ctx, agent.path, agent.args, { input: GARDEN_PROMPT })
    if (code !== 0) return { ok: false, summary: `${agent.name} exited with ${code}` }
    const rel = writeReport(home, stdout || 'The tidying ran but wrote no report.')
    return { ok: true, summary: `tidied, report in ${rel}` }
  } finally {
    writeState(home, { gardening: undefined })
    await commandJob(ctx, process.execPath, [CLI, 'backup'])
  }
}

function takeGardenLock(home) {
  const held = readState(home).gardening
  if (held && held.host !== hostname() && Date.now() - Date.parse(held.at) < LOCK_MS) {
    return { ok: false, reason: `${held.host} is tidying (since ${held.at})` }
  }
  writeState(home, { gardening: { host: hostname(), at: new Date().toISOString() } })
  commitPaths(home, ['.brain/state.json'], `brain: tidying on ${hostname()}`)
  // Pushing the lock is what claims it: when another machine pushed first, the rebase conflicts and this one backs off.
  if (readConfig(home).autoPush && !pushNow(home)) {
    pull(home)
    const now = readState(home).gardening
    if (now?.host !== hostname()) return { ok: false, reason: `${now?.host ?? 'another machine'} is tidying` }
  }
  return { ok: true }
}

/** Runs a job's command in the brain, its output to the job's log: { code, output, stdout }. */
const runCommand = (ctx, command, args, { input = '' } = {}) =>
  runToEnd(command, args, { input, cwd: ctx.home, env: { ...process.env, BRAIN_JOB: ctx.id }, onData: ctx.write })

/**
 * Runs the brain's jobs on time, one at a time (they share the git repository). State and last logs per machine, in
 * the cache dir. `onChange(list)` after every start and end. `auto: false` (a dev daemon): every job pushes the brain
 * or commits in it, so none runs on time, only when asked (`run`).
 */
export function createScheduler(home, { onChange = () => {}, log = () => {}, now = Date.now, tick = TICK, auto = true } = {}) {
  const startedAt = now()
  // Learning reads sessions from the moment the daemon first runs it here, not the machine's whole history.
  if (auto && scheduleConfig().learn) startLearning(startedAt)
  const stateFile = join(cacheDir(), 'jobs.json')
  const logFile = (id) => join(cacheDir(), 'logs', `${id}.log`)
  let saved = {}
  try {
    saved = JSON.parse(readFileSync(stateFile, 'utf-8'))
  } catch {}
  const queued = new Set()
  let current = null
  let queue = Promise.resolve()

  const list = () =>
    jobsFor(home).map(({ id, title, schedule, when }) => ({
      id,
      title,
      schedule: auto ? schedule : `${schedule} (off in dev: run it by hand)`,
      state: current === id ? 'running' : queued.has(id) ? 'queued' : 'idle',
      lastRun: saved[id]?.lastRun ?? null,
      ok: saved[id]?.ok ?? null,
      summary: saved[id]?.summary ?? null,
      duration: saved[id]?.duration ?? null,
      nextRun: nextRun(when, saved[id]?.lastRun, startedAt),
    }))

  async function execute(job) {
    queued.delete(job.id)
    current = job.id
    onChange(list())
    const start = now()
    mkdirSync(join(cacheDir(), 'logs'), { recursive: true })
    writeFileSync(logFile(job.id), `[brain] ${job.title}, ${new Date(start).toISOString()}\n`, 'utf-8')
    const ctx = { id: job.id, home, write: (text) => writeFileSync(logFile(job.id), text, { flag: 'a' }) }
    log(`job ${job.id}: started`)
    let result
    try {
      result = await job.run(ctx)
    } catch (error) {
      result = { ok: false, summary: error.message }
    }
    saved[job.id] = { lastRun: start, ok: result.ok, summary: result.summary, duration: now() - start }
    mkdirSync(cacheDir(), { recursive: true })
    writeFileSync(stateFile, `${JSON.stringify(saved, null, 2)}\n`, 'utf-8')
    current = null
    log(`job ${job.id}: ${result.ok ? 'ok' : 'FAILED'}, ${result.summary}`)
    onChange(list())
  }

  /** Queues a job now; false when it is unknown, or already queued or running. */
  function run(id) {
    const job = jobsFor(home).find((j) => j.id === id)
    if (!job || queued.has(id) || current === id) return false
    queued.add(id)
    onChange(list())
    queue = queue.then(() => execute(job))
    return true
  }

  const check = () => {
    if (!auto) return
    for (const job of list()) if (job.state === 'idle' && job.nextRun <= now()) run(job.id)
  }
  const timer = setInterval(check, tick)
  timer.unref?.()
  setImmediate(check)

  return {
    list,
    run,
    logOf: (id) => (existsSync(logFile(id)) ? readFileSync(logFile(id), 'utf-8') : ''),
    idle: () => queue,
    stop: () => clearInterval(timer),
  }
}
