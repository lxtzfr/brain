import { exec } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { lf } from './text.mjs'

/**
 * sources.md's `## <tool>` sections, as { name, fields } where fields maps each `key: value` line (`cli`, `check`,
 * `read`, `write (ask first)`, `account`, `secret`...). HTML comments (the template's example) are skipped.
 */
export function parseSources(markdown) {
  const tools = []
  let current = null
  for (const line of markdown.replace(/<!--[\s\S]*?-->/g, '').split('\n')) {
    const heading = line.match(/^##\s+(.+?)\s*$/)
    if (heading) {
      current = { name: heading[1], fields: {} }
      tools.push(current)
      continue
    }
    const field = current && line.match(/^([a-z][a-z ()_-]*?)\s*:\s*(.+)$/i)
    if (field) current.fields[field[1].toLowerCase()] = field[2].trim()
  }
  return tools
}

export function readSources(home) {
  const file = join(home, 'sources.md')
  return existsSync(file) ? parseSources(lf(readFileSync(file, 'utf-8'))) : []
}

const run = (command, cwd, timeout) =>
  new Promise((resolve) => {
    exec(command, { cwd, timeout, windowsHide: true }, (error, stdout, stderr) =>
      resolve({ ok: !error, output: `${stdout}${stderr}`.trim().split('\n').slice(-1)[0] ?? '' }))
  })

// `where` on Windows; `command -v` elsewhere (a shell builtin, hence through the shell).
const which = (cli, cwd) => run(process.platform === 'win32' ? `where ${cli}` : `command -v ${cli}`, cwd, 5_000)

/**
 * Each tool's state, all checked in parallel: 'ok' (its check passed), 'login' (installed, check failed: log in),
 * 'missing' (its CLI is not installed), 'unchecked' (no check command). The check commands are the owner's own,
 * from their sources.md, and read-only by convention.
 */
export async function checkSources(home, { timeout = 15_000 } = {}) {
  return Promise.all(readSources(home).map(async ({ name, fields }) => {
    const cli = fields.cli?.split(/[\s,(]/)[0]
    if (cli && !(await which(cli, home)).ok) return { name, cli, state: 'missing', detail: `${cli} not installed` }
    if (!fields.check) return { name, cli, state: 'unchecked', detail: 'no `check:` command' }
    const { ok, output } = await run(fields.check, home, timeout)
    return { name, cli, state: ok ? 'ok' : 'login', detail: ok ? '' : output.slice(0, 160) }
  }))
}
