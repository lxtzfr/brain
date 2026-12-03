import { matches, termsOf, tokenize } from './text.mjs'

// Where a term appears says more than how often: a hit in the path or title outweighs many in the body.
const FIELD_WEIGHTS = { path: 5, title: 5, tags: 4, summary: 3 }
const BODY_CAP = 5

/** Notes ranked for `query`: [{ rel, title, summary, score, snippet }]. */
export function search(notes, query, { limit = 10 } = {}) {
  const terms = termsOf(query)
  if (terms.length === 0) return []
  const results = []
  for (const note of notes) {
    const fields = {
      path: tokenize(note.rel.replace(/\.md$/, '')),
      title: tokenize(note.title),
      tags: tokenize(note.tags.join(' ')),
      summary: tokenize(note.summary),
    }
    const body = countTokens(note.body)
    let score = 0
    let found = 0
    for (const term of terms) {
      let termScore = 0
      for (const [field, weight] of Object.entries(FIELD_WEIGHTS)) {
        if (fields[field].some((t) => matches(t, term))) termScore += weight
      }
      let count = 0
      for (const [token, n] of body) if (matches(token, term)) count += n
      termScore += Math.min(count, BODY_CAP)
      if (termScore > 0) {
        found++
        score += termScore
      }
    }
    if (found === 0) continue
    // Notes covering more of the query's words come first.
    score = Math.round(((score * found) / terms.length) * 10) / 10
    results.push({ rel: note.rel, title: note.title, summary: note.summary, score, snippet: snippet(note.body, terms) })
  }
  return results.sort((a, b) => b.score - a.score || a.rel.localeCompare(b.rel)).slice(0, limit)
}

function countTokens(text) {
  const counts = new Map()
  for (const token of tokenize(text)) counts.set(token, (counts.get(token) ?? 0) + 1)
  return counts
}

function snippet(body, terms) {
  for (const raw of body.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    if (tokenize(line).some((t) => terms.some((term) => matches(t, term)))) {
      return line.length > 120 ? `${line.slice(0, 117)}...` : line
    }
  }
  return ''
}
