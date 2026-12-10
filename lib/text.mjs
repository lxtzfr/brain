// Words that say nothing about a note's subject, English and French (the owner's prompts mix both).
const STOP = new Set(`
a an and are as at be but by can could do for from has have how i if in into is it its just me my no not of on or
our so than that the their them then there these they this those to up was we were what when where which who why
will with would you your about also all any some such very should only over
a au aux ce ces cet cette ça comme dans de des du donc elle elles en est et etre eu fait faire il ils je la le les
leur leurs ma mais me mes moi mon ne nos notre nous on ou par pas peut plus pour qu que quel quelle qui quoi sa se
ses si son sur ta te tes toi ton tu un une vos votre vous veux veut faut aussi alors bien tout tous toute toutes
`.trim().split(/\s+/))

// Words frequent in one language and rare in the other, to tell which one a text is written in.
const LANGUAGE_WORDS = {
  French: new Set('le la les des du est et une pour dans pas que qui sur avec aux cette sont mais ou au ne se'.split(' ')),
  English: new Set('the and is are of to for with that this not be it from by an was have in when'.split(' ')),
}

function languageCounts(texts) {
  const counts = { French: 0, English: 0 }
  for (const text of texts) {
    for (const word of text.toLowerCase().split(/[^a-zà-ÿ]+/)) {
      for (const [language, words] of Object.entries(LANGUAGE_WORDS)) if (words.has(word)) counts[language]++
    }
  }
  return counts
}

/** The language most of `texts` are written in, French or English; null when nothing tells. */
export function languageOf(...texts) {
  const counts = languageCounts(texts)
  if (counts.French === counts.English) return null
  return counts.French > counts.English ? 'French' : 'English'
}

/**
 * The language a note's prose is written in, French or English, only when it clearly is: code, links and URLs left
 * out (they are English in any note), enough words, and three times more of one language than of the other. A short
 * or mixed note says null: it is never handed out to translate on a guess.
 */
export function noteLanguage(body) {
  const prose = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/\[\[[^\]]*\]\]/g, ' ')
    .replace(/\]\([^)]*\)/g, ']')
    .replace(/https?:\/\/\S+/g, ' ')
  const { French, English } = languageCounts([prose])
  if (French + English < 8) return null
  if (French >= 3 * English) return 'French'
  if (English >= 3 * French) return 'English'
  return null
}

// Notes written on Windows come with CRLF: every reader works on LF.
export const lf = (text) => text.replace(/\r\n?/g, '\n')

export const normalize = (text) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export const tokenize = (text) => normalize(text).split(/[^a-z0-9]+/).filter((t) => t.length >= 2 && !STOP.has(t))

export const termsOf = (query) => [...new Set(tokenize(query))]

// Light stemming, French and English, on normalized (accent-free) words: plurals, verb endings and common nouns
// endings fold together ("rangé"/"rangement"/"ranger" -> "rang", "tidying"/"tidy" -> "tid"). Deliberately crude: it
// only has to make a word and its inflections meet, and never strips below 3 letters.
const SUFFIXES = [
  'issements', 'issement', 'ements', 'ement', 'ments', 'ment', 'ations', 'ation', 'ings', 'ing', 'ions', 'ion',
  'eurs', 'eur', 'ies', 'iers', 'ier', 'ers', 'er', 'ees', 'ee', 'es', 'ed', 'ez', 'ait', 'ent', 's', 'e', 'y', 'i',
]
const stems = new Map()
export function stem(word) {
  let out = stems.get(word)
  if (out !== undefined) return out
  out = word
  // Only the longest suffix that leaves 3+ letters, then a trailing vowel/y and a doubled consonant ("running").
  for (const suffix of SUFFIXES) {
    if (out.endsWith(suffix) && out.length - suffix.length >= 3) {
      out = out.slice(0, -suffix.length)
      break
    }
  }
  if (out.length > 3 && /[eyi]$/.test(out)) out = out.slice(0, -1)
  if (out.length > 3 && /([^aeiou0-9])\1$/.test(out)) out = out.slice(0, -1)
  stems.set(word, out)
  return out
}

// Same stem, or (longer words only) one stem starts the other: "deploy" finds "deployment" and "deployments".
export function matches(token, term) {
  if (token === term) return true
  const a = stem(token)
  const b = stem(term)
  return a === b || (a.length >= 5 && b.length >= 5 && (a.startsWith(b) || b.startsWith(a)))
}
