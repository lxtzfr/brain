import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { loadNotes } from '../lib/notes.mjs'
import { codeRoots, localRepos, projects, repoKey } from '../lib/projects.mjs'

process.env.BRAIN_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'brain-config-'))

function clone(root, rel, origin) {
  mkdirSync(join(root, rel, '.git'), { recursive: true })
  writeFileSync(join(root, rel, '.git', 'config'), `[core]\n\tbare = false\n[remote "origin"]\n\turl = ${origin}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`)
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
  const repos = localRepos([root]).map((r) => [r.path.slice(root.length + 1).replaceAll('\\', '/'), r.key])
  assert.deepEqual(repos.sort(), [['acme/site', 'github.com/acme/site'], ['solo', 'gitlab.com/me/solo']])
})

test('projects: each note finds its clone by repo URL, then by name; a stated path wins', () => {
  const root = mkdtempSync(join(tmpdir(), 'brain-roots-'))
  clone(root, 'work/website', 'git@github.com:acme/site.git')
  clone(root, 'tools', 'git@github.com:me/tools.git')
  const home = mkdtempSync(join(tmpdir(), 'brain-projects-'))
  const note = (slug, front) => {
    mkdirSync(join(home, 'projects', slug), { recursive: true })
    writeFileSync(join(home, 'projects', slug, 'README.md'), `---\nsummary: ${slug}\ntype: project\n${front}---\n# ${slug}\n`)
  }
  note('site', 'status: active\nrepo: https://github.com/acme/site\n')
  note('tools', 'status: paused\n')
  note('gone', 'repo: git@github.com:acme/gone.git\n')
  note('pinned', `path: ${join(root, 'tools')}\n`)
  const list = Object.fromEntries(projects(loadNotes(home), localRepos([root])).map((p) => [p.slug, p]))
  assert.equal(list.site.path, join(root, 'work/website'))
  assert.equal(list.site.status, 'active')
  assert.equal(list.tools.path, join(root, 'tools'))
  assert.equal(list.gone.path, null)
  assert.equal(list.gone.repo, 'git@github.com:acme/gone.git')
  assert.equal(list.pinned.path, join(root, 'tools'))
})

test('codeRoots: the machine config wins, missing folders dropped', () => {
  const root = mkdtempSync(join(tmpdir(), 'brain-roots-'))
  writeFileSync(join(process.env.BRAIN_CONFIG_DIR, 'config.json'), JSON.stringify({ codeRoots: [root, join(root, 'nope')] }))
  assert.deepEqual(codeRoots(), [root])
})
