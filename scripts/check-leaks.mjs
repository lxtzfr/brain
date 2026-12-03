// Fails when a committed or new file names something private (a project, client, e-mail, host): this repo is public.
// The terms live in `.leak-terms` (git-ignored: listing them here would leak them), one per line, `#` comments;
// the git user's e-mail is always checked.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf-8' }).trim()

const termsFile = join(root, '.leak-terms')
const terms = existsSync(termsFile)
  ? readFileSync(termsFile, 'utf-8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  : []
try {
  const email = git('config', 'user.email')
  if (email) terms.push(email)
} catch {}

const lowered = terms.map((t) => t.toLowerCase())
const files = git('ls-files', '-co', '--exclude-standard').split('\n').filter((f) => f && f !== '.leak-terms')
let hits = 0
for (const file of files) {
  const path = join(root, file)
  if (!existsSync(path)) continue
  const text = readFileSync(path, 'utf-8')
  if (text.includes('\0')) continue
  for (const [index, line] of text.split('\n').entries()) {
    const lower = line.toLowerCase()
    lowered.forEach((term, i) => {
      if (lower.includes(term)) {
        console.log(`${file}:${index + 1}: "${terms[i]}"`)
        hits++
      }
    })
  }
}
if (!existsSync(termsFile)) console.log('[check:leaks] no .leak-terms file: only the git e-mail was checked')
console.log(`[check:leaks] ${hits} hit(s) in ${files.length} files`)
process.exitCode = hits ? 1 : 0
