import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { commitPaths } from '../lib/commit.mjs'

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

test('commitPaths: no repository, nothing done', () => {
  assert.equal(commitPaths(mkdtempSync(join(tmpdir(), 'brain-nogit-')), ['x'], 'm'), null)
})
