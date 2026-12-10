import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { test } from 'node:test'
import { loadNotes } from '../lib/notes.mjs'
import { codeRoots, declaredRepos, localRepos, projectRepos, repoKey } from '../lib/projects.mjs'

process.env.BRAIN_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'brain-config-'))

function clone(root, rel, origin) {
  mkdirSync(join(root, rel, '.git'), { recursive: true })
  writeFileSync(join(root, rel, '.git', 'config'), `[core]\n\tbare = false\n[remote "origin"]\n\turl = ${origin}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`)
  writeFileSync(join(root, rel, '.git', 'HEAD'), 'ref: refs/heads/main\n')
}

test('repoKey: one key for every form of the same remote; paths are not remotes', () => {
  const key = 'github.com/acme/site'
  for (const url of ['git@github.com:acme/site.git', 'https://github.com/acme/site', 'ssh://git@github.com:22/acme/site.git/']) {
    assert.equal(repoKey(url), key)
  }
  assert.equal(repoKey('https://gitlab.com/group/sub/repo.git'), 'gitlab.com/group/sub/repo')
  assert.equal(repoKey('C:/Git/site'), null)
  assert.equal(repoKey('site'), null)
})

test('localRepos: clones under the roots, not inside other clones, nor worktrees', () => {
  const root = mkdtempSync(join(tmpdir(), 'brain-roots-'))
  clone(root, 'acme/site', 'git@github.com:acme/site.git')
  clone(root, 'acme/site/vendor/lib', 'git@github.com:other/lib.git')
  clone(root, 'solo', 'https://gitlab.com/me/solo.git')
  mkdirSync(join(root, 'acme/site.wt/feature'), { recursive: true })
  writeFileSync(join(root, 'acme/site.wt/feature/.git'), 'gitdir: ../../site/.git/worktrees/feature\n')
  const repos = localRepos([root]).map((r) => [r.path.slice(root.length + 1).replaceAll('\\', '/'), r.key, r.web, r.branch])
  assert.deepEqual(repos.sort(), [
    ['acme/site', 'github.com/acme/site', 'https://github.com/acme/site', 'main'],
    ['solo', 'gitlab.com/me/solo', 'https://gitlab.com/me/solo', 'main'],
  ])
})

test('projectRepos: a group per project README with every clone it names; the rest in others', () => {
  const root = mkdtempSync(join(tmpdir(), 'brain-roots-'))
  clone(root, 'work/website', 'git@github.com:acme/site.git')
  clone(root, 'tools', 'git@github.com:me/tools.git')
  clone(root, 'bot/server', 'git@github.com:bot/server.git')
  clone(root, 'bot/web', 'https://github.com/bot/web')
  clone(root, 'bot/firmware', 'git@github.com:bot/firmware.git')
  clone(root, 'stray', 'git@github.com:me/stray.git')
  writeFileSync(join(root, 'bot/web/.git/HEAD'), 'ref: refs/heads/feature/login\n')
  const home = mkdtempSync(join(tmpdir(), 'brain-projects-'))
  const note = (rel, front) => {
    mkdirSync(join(home, rel, '..'), { recursive: true })
    writeFileSync(join(home, rel), `---\nsummary: ${rel}\ntype: project\n${front}---\n# ${rel}\n`)
  }
  note('projects/site/README.md', 'status: active\nrepo: https://github.com/acme/site\n')
  note('projects/site/design.md', '') // a subject note typed project: not a project of its own
  note('projects/tools/README.md', 'status: paused\n')
  note('projects/gone/README.md', 'repo: git@github.com:acme/gone.git\n')
  note('projects/pinned/README.md', `path: ${join(root, 'tools')}\n`)
  note('projects/bot/README.md', 'repo: git@github.com:bot/server.git\nrepos:\n  - git@github.com:bot/web.git\n  - https://github.com/bot/server\n')
  note('projects/firmware/README.md', '') // named like a clone inside the bot folder: it gets that one only
  const { projects, others } = projectRepos(loadNotes(home), localRepos([root]))
  const bySlug = Object.fromEntries(projects.map((p) => [p.slug, p]))
  const paths = (slug) => bySlug[slug].repos.map((r) => r.path && r.path.slice(root.length + 1).replaceAll('\\', '/'))
  assert.deepEqual(Object.keys(bySlug).sort(), ['bot', 'firmware', 'gone', 'pinned', 'site', 'tools'])
  assert.deepEqual(paths('site'), ['work/website'])
  assert.equal(bySlug.site.status, 'active')
  assert.equal(bySlug.site.repos[0].web, 'https://github.com/acme/site')
  assert.deepEqual(paths('bot').sort(), ['bot/server', 'bot/web'])
  assert.equal(bySlug.bot.repos.find((r) => r.path.endsWith('web')).branch, 'feature/login')
  assert.deepEqual(paths('firmware'), ['bot/firmware'])
  assert.deepEqual(paths('gone'), [null])
  assert.equal(bySlug.gone.repos[0].web, 'https://github.com/acme/gone')
  assert.deepEqual(paths('pinned'), ['tools'])
  assert.deepEqual(paths('tools'), []) // its clone is pinned by another note
  assert.deepEqual(others.map((r) => basename(r.path)), ['stray'])
})

test('declaredRepos: repos as a list or one value, then repo, then a source that is a remote; no duplicates', () => {
  assert.deepEqual(declaredRepos({ repos: ['git@x.com:a/b.git', 'git@x.com:a/c.git'], repo: 'git@x.com:a/b.git' }), ['git@x.com:a/b.git', 'git@x.com:a/c.git'])
  assert.deepEqual(declaredRepos({ repos: 'https://x.com/a/b', source: 'the old wiki' }), ['https://x.com/a/b'])
  assert.deepEqual(declaredRepos({}), [])
})

test('codeRoots: the machine config wins, missing folders dropped', () => {
  const root = mkdtempSync(join(tmpdir(), 'brain-roots-'))
  writeFileSync(join(process.env.BRAIN_CONFIG_DIR, 'config.json'), JSON.stringify({ codeRoots: [root, join(root, 'nope')] }))
  assert.deepEqual(codeRoots(), [root])
})
