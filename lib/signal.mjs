// Whether an owner's message looks like something durable to remember (a correction of the agent, a rule, a
// preference), by its words alone: no model, a few microseconds, so it runs on every prompt of every session. Tuned on
// real sessions for precision: most messages are requests ("je veux un bouton..."), and a hint on each would be noise.

// A pasted brief, log or document carries its own rules: the owner's own reactions are short.
const MAX_LENGTH = 800

// Lowercase, accents and curly quotes flattened: owners type fast ("deja dit", "c’est"), the cues are written plain.
const flatten = (text) =>
  text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim()

// What the owner quoted or pasted is not what they say: code blocks, quoted lines, `inline code`.
const ownWords = (text) =>
  text.replace(/```[\s\S]*?```/g, ' ').replace(/^>.*$/gm, ' ').replace(/`[^`\n]*`/g, ' ').replace(/"[^"\n]{20,}"/g, ' ')

const CUES = {
  correction: [
    /^(non|no|nope|nan)\b.{20}/, // a bare "non" answers a question; a "non, ..." with a reason corrects
    /\bpas comme ca\b/,
    /\bc'est (de )?la triche\b|\bc'est tricher\b/,
    /(^|[.!?,;:] )arrete (de|d')/, // said to the agent, not "il arrete de"
    /^pourquoi (tu |t'|as-tu )(n')?(as |avais |a )?pas\b/,
    /\b(normalement )?tu (ne )?(dois|devais|devrais|aurais du)\b/,
    /\bje (te l'ai|t'ai|vous ai) (deja )?(dit|demande)\b|\bon avait dit\b|\bcomme (je t'ai|on a) dit\b/,
    /\bsans (me )?demander\b|\bsans mon (accord|avis|ok|go)\b|\bdemande(-moi| moi)? avant\b/,
    /\b(that's|this is) (wrong|not what i)\b|\bnot like that\b|\bi (already )?(told|asked) you\b|\bwhy did(n't)? you\b/,
    /^no, |\bstop (\w+ing)\b|\bwithout asking\b|\bask (me )?(first|before)\b|\byou should(n't| not)? have\b/,
  ],
  rule: [
    /\b(ajoute|ajouter|mets|mettre|met|fais|faire|fait|une|autre|nouvelle|en) (ca )?(comme |en |une )?(rule|regle)\b/,
    /\b(plus )?jamais\b/,
    /\b(il faut|faut|tu dois|on doit) toujours\b|\btoujours (faire|mettre|utiliser|passer|demander|verifier|tester)\b/,
    /\b(desormais|dorenavant|a l'avenir|a partir de maintenant|pour les prochaines fois|la prochaine fois)\b/,
    /\b(always|never) (use|do|ask|run|push|commit|write|put|add|make|create|keep|let|start|send|leave|touch|change)\b/,
    /\bnever again\b|\bdon't ever\b|\bfrom now on\b|\bgoing forward\b|\bnext time\b|\bmake (it|this) a rule\b/,
  ],
  preference: [
    /\bje (ne )?(veux|voulais) (pas|plus|jamais|toujours)\b/,
    /\bje prefere(rais)?\b|\bj'aime pas\b|\bje n'aime pas\b/,
    /\bi (really )?(prefer|hate|don't like|do not like)\b|\bi'd rather\b|\bi would rather\b|\bi (don't|do not) want\b/,
  ],
}

/** What an owner's message looks like: 'correction', 'rule' or 'preference', or null (most messages: a request). */
export function ownerSignal(text) {
  const message = String(text ?? '')
  if (!message.trim() || message.length > MAX_LENGTH || message.trimStart().startsWith('/')) return null
  const words = flatten(ownWords(message))
  for (const [kind, cues] of Object.entries(CUES)) if (cues.some((cue) => cue.test(words))) return kind
  return null
}
