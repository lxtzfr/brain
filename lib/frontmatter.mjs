// Notes only need a YAML subset (`key: value`, `key: [a, b]`, `key:` + `- item` lines): no dependency for it.

const FENCE = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/

/** { data, body, error }: data is null when the note has no frontmatter or it does not parse. */
export function parseNote(text) {
  const match = text.match(FENCE)
  if (!match) return { data: null, body: text, error: null }
  const body = text.slice(match[0].length)
  try {
    return { data: parseYaml(match[1]), body, error: null }
  } catch (error) {
    return { data: null, body, error: error.message }
  }
}

function parseYaml(source) {
  const data = {}
  let listKey = null
  for (const [index, line] of source.split(/\r?\n/).entries()) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    const item = line.match(/^\s*-\s+(.*)$/)
    if (item) {
      if (!listKey) throw new Error(`frontmatter line ${index + 1}: a list item without its key`)
      data[listKey].push(scalar(item[1]))
      continue
    }
    const pair = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
    if (!pair) throw new Error(`frontmatter line ${index + 1}: expected "key: value"`)
    const [, key, value] = pair
    listKey = value === '' ? key : null
    data[key] = value === '' ? [] : value.startsWith('[') && value.endsWith(']') ? inlineList(value) : scalar(value)
  }
  return data
}

const inlineList = (value) => value.slice(1, -1).split(',').map((v) => scalar(v)).filter((v) => v !== '')

function scalar(value) {
  const v = value.trim()
  const quoted = v.length >= 2 && (v[0] === '"' || v[0] === "'") && v.at(-1) === v[0]
  return quoted ? v.slice(1, -1) : v
}

export function frontmatter(data) {
  const lines = Object.entries(data).map(([key, value]) =>
    Array.isArray(value) ? `${key}: [${value.join(', ')}]` : `${key}: ${value}`)
  return `---\n${lines.join('\n')}\n---\n`
}
