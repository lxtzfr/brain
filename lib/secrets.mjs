import { lf } from './text.mjs'
import { run } from './proc.mjs'

// Formats specific enough to be a credential whatever surrounds them: an error, the note must not keep it.
const SECRETS = [
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ['GitLab token', /\bglpat-[A-Za-z0-9_-]{20,}\b/],
  ['API key (sk-)', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}\b/],
  ['Stripe key', /\b[rs]k_(?:live|test)_[A-Za-z0-9]{16,}\b/],
  ['AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Slack token', /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/],
  ['JWT', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['URL with a password', /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:[^\s/@]{3,}@/i],
]

// `password: x` with a real-looking value. A vault reference (`svc/host/account#FIELD`), a placeholder (`<token>`,
// `***`, `$VAR`) or a sentence is not a secret.
const ASSIGNMENT = /\b(password|passwd|pwd|secret|token|api[_-]?key|mot de passe|mdp)\s*[:=]\s*["']?([^\s"'`]{8,})/i
const SAFE_VALUE = /^(?:<.*>|\*+|\$\{?[A-Z_]+\}?|[a-z]+\/[^#\s]+(?:#[A-Z0-9_]+)?|https?:\/\/\S+)$/

/** Possible credentials in `text`: [{ line, kind, preview }]. The preview never shows more than 4 characters. */
export function findSecrets(text) {
  const found = []
  for (const [index, line] of text.split('\n').entries()) {
    const hit = SECRETS.find(([, re]) => re.test(line))
    if (hit) {
      found.push({ line: index + 1, kind: hit[0], preview: preview(line.match(hit[1])[0]) })
      continue
    }
    const assignment = line.match(ASSIGNMENT)
    if (assignment && !SAFE_VALUE.test(assignment[2]) && /\d/.test(assignment[2]) && /[A-Za-z]/.test(assignment[2])) {
      found.push({ line: index + 1, kind: `${assignment[1].toLowerCase()} value`, preview: preview(assignment[2]) })
    }
  }
  return found
}

const preview = (secret) => `${secret.slice(0, 4)}…`

/** Possible credentials in the brain's staged changes (pre-commit): [{ rel, line, kind, preview }]. */
export function stagedSecrets(home) {
  // Not proc's `git`: run as the pre-commit hook, it must read the index of the commit being made (GIT_INDEX_FILE).
  const git = (...args) => run('git', args, { cwd: home, encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 })
  const files = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z').split('\0').filter(Boolean)
  return files.flatMap((rel) => {
    const content = lf(git('show', `:${rel}`))
    return content.includes('\0') ? [] : findSecrets(content).map((s) => ({ rel, ...s }))
  })
}
