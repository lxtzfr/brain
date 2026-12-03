import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { AGENTS, enabledAgents } from './agents.mjs'
import { readConfig } from './backup.mjs'
import { setBlock } from './blocks.mjs'
import { localDate } from './capture.mjs'
import { BrainError } from './errors.mjs'
import { readManifest, writeManifest } from './home.mjs'
import { PKG_ROOT, pkg } from './package.mjs'
import { compareVersions } from './version.mjs'

export const SKILLS_DIR = AGENTS.claude.skillsDir
export const HOOKS = AGENTS.claude.hooks.events
const SKILL_DIRS = [...new Set(Object.values(AGENTS).map((agent) => agent.skillsDir))]
const BLOCK = 'brain'

const sha = (buffer) => createHash('sha256').update(buffer).digest('hex')
const read = (file) => (existsSync(file) ? readFileSync(file, 'utf-8') : '')
const template = (name) => readFileSync(join(PKG_ROOT, 'template', name), 'utf-8')

function filesUnder(dir, rel = '') {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = rel ? `${rel}/${entry.name}` : entry.name
    return entry.isDirectory() ? filesUnder(join(dir, entry.name), path) : [path]
  })
}

function writeIfChanged(file, content) {
  if (read(file) === content) return false
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content, 'utf-8')
  return true
}

/**
 * Brings the brain's managed files to this package's version: the `brain-*` skills (copies tracked by hash in the
 * manifest: one edited by hand is kept unless `force`), the managed blocks of AGENTS.md and .gitignore, and for each
 * agent the brain uses (`agents` in .brain/config.json) its skills folder, context file import and hooks; sources.md
 * the first time. Returns what changed, and the versions it went `from` and `to`. Refuses a CLI older than the brain:
 * a brain synced on another machine would be downgraded.
 */
export function sync(home, { force = false } = {}) {
  const manifest = readManifest(home)
  if (compareVersions(pkg.version, manifest.brain) < 0) {
    throw new BrainError(`this brain is at ${manifest.brain}, the CLI at ${pkg.version}: run \`brain update\` to get the newer CLI first`)
  }
  const files = {}
  const report = { written: [], kept: [], removed: [], from: manifest.brain, to: pkg.version }
  const agents = enabledAgents(readConfig(home))
  const skillDirs = [...new Set(agents.map((name) => AGENTS[name].skillsDir))]
  const shipped = filesUnder(join(PKG_ROOT, 'skills'))

  for (const dir of skillDirs) {
    for (const rel of shipped) {
      const dest = `${dir}/${rel}`
      const file = join(home, dest)
      const content = readFileSync(join(PKG_ROOT, 'skills', rel))
      const hash = sha(content)
      const current = existsSync(file) ? sha(readFileSync(file)) : null
      if (current && current !== hash && current !== manifest.files[dest] && !force) {
        files[dest] = manifest.files[dest] ?? hash // still flagged as edited on the next sync
        report.kept.push(dest)
        continue
      }
      if (current !== hash) {
        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file, content)
        report.written.push(dest)
      }
      files[dest] = hash
    }
  }

  // Copies no longer shipped, or of an agent the brain stopped using.
  for (const [dest, hash] of Object.entries(manifest.files)) {
    const dir = SKILL_DIRS.find((d) => dest.startsWith(`${d}/`))
    if (dest in files || !dir) continue
    const file = join(home, dest)
    if (!existsSync(file)) continue
    if (sha(readFileSync(file)) !== hash && !force) report.kept.push(dest)
    else {
      rmSync(file)
      pruneEmptyDirs(dirname(file), home)
      report.removed.push(dest)
    }
  }

  const changed = (rel, content) => writeIfChanged(join(home, rel), content) && report.written.push(rel)
  changed('AGENTS.md', setBlock(read(join(home, 'AGENTS.md')), BLOCK, template('agents.md')))
  changed('.gitignore', setBlock(read(join(home, '.gitignore')), BLOCK, template('gitignore'), 'hash'))
  for (const { context } of agents.map((name) => AGENTS[name])) {
    if (!context) continue
    const current = read(join(home, context.file))
    if (!current.split(/\r?\n/).some((line) => line.trim() === context.line)) {
      changed(context.file, `${context.line}\n${current ? `\n${current}` : ''}`)
    }
  }
  if (!existsSync(join(home, 'sources.md'))) changed('sources.md', template('sources.md').replaceAll('{{date}}', localDate()))
  for (const [name, { hooks }] of Object.entries(AGENTS)) {
    if (ensureHooks(home, hooks, agents.includes(name))) report.written.push(hooks.file)
  }
  if (ensurePreCommit(home)) report.written.push('.git/hooks/pre-commit')

  writeManifest(home, { brain: pkg.version, files })
  return report
}

const PRE_COMMIT_MARK = '# brain: managed by `brain sync`'
const PRE_COMMIT = `#!/bin/sh
${PRE_COMMIT_MARK}. Refuses a commit that adds a possible secret (\`brain secrets --staged\`).
command -v brain >/dev/null 2>&1 || exit 0
exec brain secrets --staged
`

/** The brain's pre-commit guard against secrets, per machine (git hooks are not committed). Never replaces another hook. */
function ensurePreCommit(home) {
  if (!existsSync(join(home, '.git', 'HEAD'))) return false // no repository, or a worktree's .git file
  const file = join(home, '.git', 'hooks', 'pre-commit')
  if (existsSync(file) && !read(file).includes(PRE_COMMIT_MARK)) return false
  const changed = writeIfChanged(file, PRE_COMMIT)
  if (changed) chmodSync(file, 0o755)
  return changed
}

function pruneEmptyDirs(dir, stop) {
  while (dir.startsWith(stop) && dir !== stop && existsSync(dir) && readdirSync(dir).length === 0) {
    rmdirSync(dir)
    dir = dirname(dir)
  }
}

/**
 * Adds (or fixes) brain's hooks in an agent's hooks file, keeping every other setting and hook; for an agent the brain
 * no longer uses, takes them out. Claude Code and Gemini CLI settings and Codex's hooks.json share the `hooks` shape.
 */
function ensureHooks(home, { file: rel, events, timeoutMs }, enabled) {
  const file = join(home, rel)
  if (!enabled && !existsSync(file)) return false
  let settings = {}
  if (existsSync(file)) {
    try {
      settings = JSON.parse(readFileSync(file, 'utf-8'))
    } catch (error) {
      throw new BrainError(`${file} is not valid JSON (${error.message}): fix it, then run the command again`)
    }
  }
  const isOurs = (hook) => hook.command?.startsWith('brain hook')
  settings.hooks ??= {}
  for (const [event, command] of Object.entries(events)) {
    const groups = settings.hooks[event] ?? []
    if (!enabled) {
      const kept = groups.map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => !isOurs(h)) })).filter((g) => g.hooks.length)
      if (kept.length) settings.hooks[event] = kept
      else delete settings.hooks[event]
      continue
    }
    settings.hooks[event] = groups
    const wanted = { type: 'command', command, ...(timeoutMs ? { name: 'brain', timeout: timeoutMs } : {}) }
    const ours = groups.flatMap((group) => group.hooks ?? []).find(isOurs)
    if (ours) Object.assign(ours, wanted)
    else groups.push({ hooks: [wanted] })
  }
  if (Object.keys(settings.hooks).length === 0) delete settings.hooks
  if (!enabled && Object.keys(settings).length === 0) {
    rmSync(file) // held only brain's hooks
    return true
  }
  return writeIfChanged(file, `${JSON.stringify(settings, null, 2)}\n`)
}
