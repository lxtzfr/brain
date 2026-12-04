import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { commitPaths } from '../lib/commit.mjs'
import { writeManifest } from '../lib/home.mjs'
import { syncBrain } from '../lib/install.mjs'
import { pkg } from '../lib/package.mjs'

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf-8' }).trim()

test('commitPaths: commits only the given paths, leaves the owner\'s staged work alone', () => {
  const home = mkdtempSync(join(tmpdir(), 'brain-commit-'))
  git(home, 'init', '-q')
  git(home, 'config', 'user.email', 'me@example.com')
  git(home, 'config', 'user.name', 'Me')
  writeFileSync(join(home, 'managed.md'), 'v1')
  writeFileSync(join(home, 'mine.md'), 'draft')
  git(home, 'add', 'mine.md')

  assert.match(commitPaths(home, ['managed.md'], 'brain: sync'), /^[0-9a-f]+$/)
  assert.equal(git(home, 'show', '--name-only', '--format=', 'HEAD'), 'managed.md')
  assert.equal(git(home, 'diff', '--cached', '--name-only'), 'mine.md')
  assert.equal(commitPaths(home, ['managed.md'], 'again'), null)
})

test('commitPaths: commits in the brain even when run from a git hook of another repository (GIT_DIR, GIT_INDEX_FILE set)', () => {
  const init = (prefix) => {
    const dir = mkdtempSync(join(tmpdir(), prefix))
    git(dir, 'init', '-q')
    git(dir, 'config', 'user.email', 'me@example.com')
    git(dir, 'config', 'user.name', 'Me')
    writeFileSync(join(dir, 'base.md'), 'base')
    git(dir, 'add', '.')
    git(dir, 'commit', '-q', '-m', 'base')
    return dir
  }
  const clone = init('brain-hookclone-')
  const home = init('brain-hookhome-')
  const saved = { GIT_DIR: process.env.GIT_DIR, GIT_INDEX_FILE: process.env.GIT_INDEX_FILE }
  process.env.GIT_DIR = join(clone, '.git')
  process.env.GIT_INDEX_FILE = join(clone, '.git', 'index')
  try {
    writeFileSync(join(home, 'managed.md'), 'v1')
    assert.match(commitPaths(home, ['managed.md'], 'brain: sync'), /^[0-9a-f]+$/)
  } finally {
    for (const [key, value] of Object.entries(saved)) value === undefined ? delete process.env[key] : (process.env[key] = value)
  }
  assert.equal(git(home, 'log', '-1', '--format=%s'), 'brain: sync')
  assert.equal(git(clone, 'log', '-1', '--format=%s'), 'base')
  assert.equal(git(clone, 'status', '--porcelain'), '')
})

test('syncBrain --commit: commits the managed files, not the per-machine git hook', () => {
  const home = mkdtempSync(join(tmpdir(), 'brain-synccommit-'))
  git(home, 'init', '-q')
  git(home, 'config', 'user.email', 'me@example.com')
  git(home, 'config', 'user.name', 'Me')
  writeManifest(home, { brain: pkg.version, files: {} })
  syncBrain(home, { commit: true })
  const committed = git(home, 'show', '--name-only', '--format=', 'HEAD').split('\n')
  assert.ok(committed.includes('AGENTS.md') && committed.includes('.brain/manifest.json'))
  assert.ok(!committed.some((f) => f.startsWith('.git/')))
  assert.equal(git(home, 'status', '--porcelain'), '')
})

test('commitPaths: no repository, nothing done', () => {
  assert.equal(commitPaths(mkdtempSync(join(tmpdir(), 'brain-nogit-')), ['x'], 'm'), null)
})
