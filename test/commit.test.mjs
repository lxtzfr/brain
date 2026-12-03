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
