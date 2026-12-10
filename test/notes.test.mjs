import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { parseNote } from '../lib/frontmatter.mjs'
import { buildIndex } from '../lib/index.mjs'
import { lint } from '../lib/lint.mjs'
import { loadNotes } from '../lib/notes.mjs'
import { search } from '../lib/search.mjs'
import { stem } from '../lib/text.mjs'

function brainWith(files) {
  const home = mkdtempSync(join(tmpdir(), 'brain-test-'))
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(home, rel)), { recursive: true })
    writeFileSync(join(home, rel), text)
  }
  return home
}

test('frontmatter: scalars, inline and block lists, quotes', () => {
  const { data, body } = parseNote('---\nsummary: "A: b"\ntags: [x, y]\nlinks:\n  - one\n  - two\n---\n# T\n')
  assert.deepEqual(data, { summary: 'A: b', tags: ['x', 'y'], links: ['one', 'two'] })
  assert.equal(body, '# T\n')
})

test('frontmatter: none, and an invalid one reported', () => {
  assert.equal(parseNote('# Just text').data, null)
  assert.match(parseNote('---\nnot yaml at all\n---\n').error, /line 1/)
})

test('search: title and summary outrank body mentions; accents and plurals match', () => {
  const home = brainWith({
    'projects/site/README.md': '---\nsummary: Le site vitrine déployé sur Cloudflare\n---\n# Site\n',
    'notes/misc.md': '---\nsummary: Divers\n---\n# Misc\nOn a parlé du site une fois.\n',
    'notes/other.md': '# Other\nNothing here.\n',
  })
  const hits = search(loadNotes(home), 'deploiement du site cloudflare')
  assert.deepEqual(hits.map((h) => h.rel), ['projects/site/README.md', 'notes/misc.md'])
  assert.equal(search(loadNotes(home), 'le la de').length, 0)
})

test('search: stems fold French and English inflections, without noise', () => {
  assert.equal(stem('rangement'), stem('ranger'))
  assert.equal(stem('rangement'), stem('range'))
  assert.equal(stem('notes'), stem('note'))
  assert.equal(stem('tidying'), stem('tidy'))
  assert.equal(stem('running'), stem('run'))
  const home = brainWith({
    'notes/rangement.md': '---\nsummary: Le rangement des notes dans le brain\n---\n# Rangement\n',
    'notes/tidy.md': '---\nsummary: Tidying the vault\n---\n# Tidy\n',
    'notes/cuisine.md': '---\nsummary: Recettes de cuisine\n---\n# Cuisine\n',
    'notes/note.md': '---\nsummary: Une note sur la notion de temps\n---\n# Temps\n',
  })
  const rels = (q) => search(loadNotes(home), q).map((h) => h.rel)
  assert.deepEqual(rels('comment ranger'), ['notes/rangement.md'])
  assert.deepEqual(rels('rangé'), ['notes/rangement.md'])
  assert.deepEqual(rels('tidy'), ['notes/tidy.md'])
  assert.deepEqual(rels('tidying the vaults'), ['notes/tidy.md'])
  // Unrelated questions find nothing.
  for (const q of ['weather forecast tomorrow', 'qui est mon médecin', 'installation windows']) assert.deepEqual(rels(q), [])
})

test('notes: root steering files are not notes; README title falls back to its folder', () => {
  const home = brainWith({ 'AGENTS.md': '# A', '_index.md': '# I', 'projects/brain/README.md': 'no heading' })
  const notes = loadNotes(home)
  assert.deepEqual(notes.map((n) => [n.rel, n.title]), [['projects/brain/README.md', 'brain']])
})

test('lint: broken links are errors, code is ignored, wiki links resolve to folders', () => {
  const home = brainWith({
    'projects/brain/README.md': '---\nsummary: s\n---\n# Brain\n',
    'notes/a.md': '---\nsummary: s\n---\n# A\n[[brain]] [ok](../projects/brain/README.md) [[missing]] `[[in-code]]`\n',
  })
  const issues = lint(home, loadNotes(home))
  assert.deepEqual(issues, [{ rel: 'notes/a.md', level: 'error', message: 'line 2: broken link [[missing]]' }])
})

test('lint: type project only on a project README; repos are git remotes', () => {
  const home = brainWith({
    'projects/bot/README.md': '---\nsummary: s\ntype: project\nrepos:\n  - git@github.com:bot/web.git\n  - C:/Git/bot\n---\n# Bot\n',
    'projects/bot/wiring.md': '---\nsummary: s\ntype: project\n---\n# Wiring\n',
  })
  assert.deepEqual(lint(home, loadNotes(home)).map((i) => [i.rel, i.message.split(' ')[0]]), [
    ['projects/bot/README.md', '`C:/Git/bot`'],
    ['projects/bot/wiring.md', '`type:'],
  ])
})

test('index: grouped by top folder, with summaries', () => {
  const home = brainWith({ 'me/profile.md': '---\nsummary: Who I am\n---\n# Profile\n', 'sources.md': '# Sources\n' })
  const index = buildIndex(loadNotes(home))
  assert.match(index, /## \(root\)\n\n- \[Sources\]\(sources\.md\)/)
  assert.match(index, /## me\n\n- \[Profile\]\(me\/profile\.md\) - Who I am/)
})
