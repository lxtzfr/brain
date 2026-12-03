import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { setBlock } from './blocks.mjs'
import { localDate } from './capture.mjs'
import { BrainError } from './errors.mjs'
import { readManifest, writeManifest } from './home.mjs'
import { PKG_ROOT, pkg } from './package.mjs'
import { compareVersions } from './version.mjs'

export const SKILLS_DIR = '.claude/skills'
// Claude Code hook event -> brain's command for it.
export const HOOKS = { UserPromptSubmit: 'brain hook prompt', SessionStart: 'brain hook session', Stop: 'brain hook stop' }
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
 * manifest: one edited by hand is kept unless `force`), the managed blocks of AGENTS.md and .gitignore, CLAUDE.md's
 * import, the hooks in .claude/settings.json, and sources.md the first time. Returns what changed, and the versions
 * it went `from` and `to`. Refuses a CLI older than the brain: a brain synced on another machine would be downgraded.
 */
export function sync(home, { force = false } = {}) {
  const manifest = readManifest(home)
  if (compareVersions(pkg.version, manifest.brain) < 0) {
    throw new BrainError(`this brain is at ${manifest.brain}, the CLI at ${pkg.version}: run \`brain update\` to get the newer CLI first`)
  }
  const files = {}
  const report = { written: [], kept: [], removed: [], from: manifest.brain, to: pkg.version }

  for (const rel of filesUnder(join(PKG_ROOT, 'skills'))) {
    const dest = `${SKILLS_DIR}/${rel}`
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

  for (const [dest, hash] of Object.entries(manifest.files)) {
    if (dest in files || !dest.startsWith(`${SKILLS_DIR}/`)) continue
    const file = join(home, dest)
    if (!existsSync(file)) continue
    if (sha(readFileSync(file)) !== hash && !force) report.kept.push(dest)
    else {
      rmSync(file)
      pruneEmptyDirs(dirname(file), join(home, SKILLS_DIR))
      report.removed.push(dest)
    }
  }

  const changed = (rel, content) => writeIfChanged(join(home, rel), content) && report.written.push(rel)
  changed('AGENTS.md', setBlock(read(join(home, 'AGENTS.md')), BLOCK, template('agents.md')))
  changed('.gitignore', setBlock(read(join(home, '.gitignore')), BLOCK, template('gitignore'), 'hash'))
  const claude = read(join(home, 'CLAUDE.md'))
  if (!/^@AGENTS\.md\s*$/m.test(claude)) changed('CLAUDE.md', `@AGENTS.md\n${claude ? `\n${claude}` : ''}`)
  if (!existsSync(join(home, 'sources.md'))) changed('sources.md', template('sources.md').replaceAll('{{date}}', localDate()))
  if (ensureHooks(home)) report.written.push('.claude/settings.json')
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

/** Adds (or fixes) brain's hooks in .claude/settings.json, keeping every other setting and hook. */
function ensureHooks(home) {
  const file = join(home, '.claude', 'settings.json')
  let settings = {}
  if (existsSync(file)) {
    try {
      settings = JSON.parse(readFileSync(file, 'utf-8'))
    } catch (error) {
      throw new BrainError(`${file} is not valid JSON (${error.message}): fix it, then run the command again`)
    }
  }
  settings.hooks ??= {}
  for (const [event, command] of Object.entries(HOOKS)) {
    settings.hooks[event] ??= []
    const ours = settings.hooks[event].flatMap((group) => group.hooks ?? []).find((h) => h.command?.startsWith('brain hook'))
    if (ours) ours.command = command
    else settings.hooks[event].push({ hooks: [{ type: 'command', command }] })
  }
  return writeIfChanged(file, `${JSON.stringify(settings, null, 2)}
`)
}
