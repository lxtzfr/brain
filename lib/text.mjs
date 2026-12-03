// Words that say nothing about a note's subject, English and French (the owner's prompts mix both).
const STOP = new Set(`
a an and are as at be but by can could do for from has have how i if in into is it its just me my no not of on or
our so than that the their them then there these they this those to up was we were what when where which who why
will with would you your about also all any some such very should only over
a au aux ce ces cet cette ça comme dans de des du donc elle elles en est et etre eu fait faire il ils je la le les
leur leurs ma mais me mes moi mon ne nos notre nous on ou par pas peut plus pour qu que quel quelle qui quoi sa se
ses si son sur ta te tes toi ton tu un une vos votre vous veux veut faut aussi alors bien tout tous toute toutes
`.trim().split(/\s+/))

// Notes written on Windows come with CRLF: every reader works on LF.
export const lf = (text) => text.replace(/\r\n?/g, '\n')

export const normalize = (text) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export const tokenize = (text) => normalize(text).split(/[^a-z0-9]+/).filter((t) => t.length >= 2 && !STOP.has(t))

export const termsOf = (query) => [...new Set(tokenize(query))]

// Prefix matching stands in for stemming: "projet" finds "projets", "deploy" finds "deployment".
export const matches = (token, term) =>
  token === term || (term.length >= 4 && token.length >= 4 && (token.startsWith(term) || term.startsWith(token)))
