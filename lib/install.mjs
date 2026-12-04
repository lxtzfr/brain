import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { BrainError, log } from './errors.mjs'
import { defaultHome, isHome, MANIFEST, writeManifest } from './home.mjs'
import { detectAgents } from './agents.mjs'
import { pushNow, readConfig } from './backup.mjs'
import { changesBetween } from './changelog.mjs'
import { commitPaths, sourceCommit } from './commit.mjs'
import { installMachineFiles } from './machine.mjs'
import { isDevClone, PKG_ROOT, pkg } from './package.mjs'
import { sync } from './sync.mjs'
import { checkForUpdate, compareVersions, installSource } from './version.mjs'
import { gitEnv, run, runShell } from './proc.mjs'

/** Creates a brain in `target` (default ~/brain): managed files, sources.md, git repository. */
export function init(target) {
  const home = resolve(target ?? defaultHome())
  if (isHome(home)) throw new BrainError(`${home} is already a brain: run \`brain update\` in it`)
  mkdirSync(home, { recursive: true })
  writeManifest(home, { brain: pkg.version, files: {} })
  const configFile = join(home, '.brain', 'config.json')
  if (!existsSync(configFile)) {
    const agents = detectAgents()
    writeFileSync(configFile, `${JSON.stringify({ agents }, null, 2)}\n`, 'utf-8')
    log(`agents: ${agents.join(', ')} (found on this machine; \`agents\` in .brain/config.json)`)
  }
  if (!existsSync(join(home, '.git'))) {
    try {
      run('git', ['init', '-q'], { cwd: home, stdio: 'ignore', env: gitEnv() })
      log('git repository created (nothing committed, no remote: push it wherever you want)')
    } catch {
      log('git not found: the brain works without it, but has no history')
    }
  }
  // After git init: sync also installs the pre-commit guard against secrets.
  printReport(sync(home))
  machine(home)
  log(`brain ready in ${home}`)
  log(`next: open a session there (\`cd "${home}"\` then \`claude\`) and say "set up my brain"`)
  return home
}

/**
 * Updates the CLI (npm install of its latest release, unless it runs from a developer's clone), then syncs the
 * brain's managed files with the new version.
 */
export async function update(home, { force = false, self = true, check = false, commit = false } = {}) {
  if (check) {
    const { current, latest, available } = await checkForUpdate({ fresh: true })
    if (!latest) throw new BrainError(`could not read the latest release of ${pkg.repository}: try again later`)
    log(available ? `update available: ${current} -> ${latest} (\`brain update\`)` : `up to date (${current})`)
    return
  }
  if (self && !isDevClone()) {
    const source = installSource(pkg.repository)
    log(`updating the CLI from ${source}`)
    // One command string: npm is a .cmd on Windows, which Node only spawns through a shell.
    if (runShell(`npm install -g ${source}`, { stdio: 'inherit' }).status !== 0) {
      throw new BrainError('npm install failed: the brain was left as it was')
    }
    // This process still runs the old code: the new CLI syncs.
    const args = ['brain', 'sync', ...(force ? ['--force'] : []), ...(commit ? ['--commit'] : [])].join(' ')
    const result = runShell(args, { cwd: home, stdio: 'inherit', env: { ...process.env, BRAIN_HOME: home } })
    if (result.status !== 0) throw new BrainError('`brain sync` failed after the CLI update')
    return
  }
  if (isDevClone()) log(`running from the clone ${PKG_ROOT}: syncing from it (update it with git)`)
  syncBrain(home, { force, commit })
  machine(home)
}

/** This machine's files outside the brain (lib/machine.mjs), with what changed. */
export function machine(home) {
  for (const line of installMachineFiles(home)) log(line)
}

/** Syncs, prints what changed, and with `commit` commits the managed files that changed (only them) in the brain. */
export function syncBrain(home, { force = false, commit = false } = {}) {
  const report = sync(home, { force })
  printReport(report)
  if (!commit) return report
  const from = isDevClone() ? sourceCommit(PKG_ROOT) : null
  // .git/hooks/* are per machine, never committed.
  const paths = [...report.written, ...report.removed, MANIFEST].filter((rel) => !rel.startsWith('.git/'))
  const id = commitPaths(home, paths, `brain: sync ${pkg.version}${from ? ` (${from})` : ''}`)
  if (id) log(`committed ${id} in the brain${readConfig(home).autoPush && pushNow(home) ? ', pushed' : ''}`)
  return report
}

export function printReport({ written, kept, removed, from, to }) {
  const upgraded = Boolean(from) && compareVersions(from, to) < 0
  if (upgraded) {
    log(`updated ${from} -> ${to}`)
    // The changelog is what the agent running the update reads: BREAKING lines say what to do in the brain.
    for (const { version, text } of changesBetween(from, to)) console.log(`\n## ${version}\n${text}\n`)
  }
  for (const rel of written) log(`wrote ${rel}`)
  for (const rel of removed) log(`removed ${rel} (no longer shipped)`)
  for (const rel of kept) log(`kept ${rel}: edited by hand (\`--force\` overwrites it; or move your changes into your own skill)`)
  if (!upgraded && !written.length && !removed.length && !kept.length) log(`up to date (brain ${pkg.version})`)
}
