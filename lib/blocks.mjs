// A managed block is the part of a user's file that `brain update` owns; everything around it is the user's.

const markers = (name, style) =>
  style === 'md' ? [`<!-- ${name}:start -->`, `<!-- ${name}:end -->`] : [`# ${name}:start`, `# ${name}:end`]

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** `text` with the block `name` set to `content`: replaced in place, or put first when missing. */
export function setBlock(text, name, content, style = 'md') {
  const [open, close] = markers(name, style)
  const block = `${open}\n${content.trim()}\n${close}`
  const existing = new RegExp(`${escape(open)}[\\s\\S]*?${escape(close)}`)
  if (existing.test(text)) return text.replace(existing, () => block)
  return text.trim() ? `${block}\n\n${text.trimStart()}` : `${block}\n`
}
