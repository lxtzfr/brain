import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { backup, gitState } from '../lib/backup.mjs'
import { writeManifest } from '../lib/home.mjs'
import { sessionHint } from '../lib/hook-session.mjs'
import { stopHook } from '../lib/hook-stop.mjs'
import { pkg } from '../lib/package.mjs'

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const fakeKey = `AK${'IA'}${'Q'.repeat(16)}` // built at run time: secret scanners

function identity(dir) {
  git(dir, 'config', 'user.email', 'me@example.com')
  git(dir, 'config', 'user.name', 'Me')
  git(dir, 'config', 'core.hooksPath', join(dir, 'no-hooks')) // the machine's brain hooks stay out of the test
}

/** A bare remote and a brain cloned from it, with one commit pushed. */
function brainWithRemote() {
  const root = mkdtempSync(join(tmpdir(), 'brain-backup-'))
  const remote = join(root, 'remote.git')
  git(root, 'init', '-q', '--bare', '-b', 'main', remote)
  const home = join(root, 'brain')
  git(root, 'clone', '-q', remote, home)
  identity(home)
  git(home, 'checkout', '-q', '-b', 'main')
  writeManifest(home, { brain: pkg.version, files: {} })
  git(home, 'add', '-A')
  git(home, 'commit', '-q', '-m', 'init')
  git(home, 'push', '-q', '-u', 'origin', 'main')
  return { root, remote, home }
}

const note = (home, rel, text) => {
  mkdirSync(join(home, rel, '..'), { recursive: true })
  writeFileSync(join(home, rel), text)
}

test('backup: commits every change with a readable message and pushes it', () => {
  const { home, remote } = brainWithRemote()
  note(home, 'me/profile.md', '# Me\n')
  assert.deepEqual(gitState(home), { dirty: 1, ahead: 0, behind: 0, remote: true })
  const { committed, pushed } = backup(home)
  assert.ok(committed)
  assert.equal(pushed, true)
  assert.equal(git(remote, 'log', '-1', '--format=%s', 'main'), 'brain: save me/profile.md')
  assert.deepEqual(gitState(home), { dirty: 0, ahead: 0, behind: 0, remote: true })
})

test('backup: autoPush off commits without pushing', () => {
  const { home } = brainWithRemote()
  writeFileSync(join(home, '.brain', 'config.json'), '{ "autoPush": false }\n')
  note(home, 'a.md', '# A\n')
  const { committed, pushed } = backup(home)
  assert.ok(committed)
  assert.equal(pushed, false)
  assert.equal(gitState(home).ahead, 1)
})

test('stop hook: a refused commit goes back to the agent once, the tree left unstaged', () => {
  const { home } = brainWithRemote()
  git(home, 'config', '--unset', 'core.hooksPath')
  writeFileSync(join(home, '.git/hooks/pre-commit'), '#!/bin/sh\necho "leak.md:1: possible AWS access key" >&2\nexit 1\n', { mode: 0o755 })
  note(home, 'leak.md', `${fakeKey}\n`)
  const out = stopHook({ cwd: home })
  assert.equal(out.exitCode, 2)
  assert.match(out.stderr, /autosave refused:\n.*possible AWS access key/)
  assert.equal(git(home, 'diff', '--cached', '--name-only'), '')
  assert.deepEqual(stopHook({ cwd: home, stop_hook_active: true }), {})
})

test('session start pulls what another machine pushed; a conflict is reported and rolled back', async () => {
  const { root, remote, home } = brainWithRemote()
  const other = join(root, 'other')
  git(root, 'clone', '-q', remote, other)
  identity(other)
  note(other, 'notes/idea.md', '# Idea\nfrom the laptop\n')
  backup(other)

  assert.equal(await sessionHint({ cwd: home }, { checkUpdate: false }), '')
  assert.ok(existsSync(join(home, 'notes/idea.md')))

  note(other, 'notes/idea.md', '# Idea\nlaptop edit\n')
  backup(other)
  note(home, 'notes/idea.md', '# Idea\ndesktop edit\n')
  backup(home, { push: 'none' })
  assert.match(await sessionHint({ cwd: home }, { checkUpdate: false }), /^\[brain\] `git pull --rebase` hit a conflict/)
  assert.ok(!existsSync(join(home, '.git/rebase-merge')))
  assert.equal(gitState(home).dirty, 0)
})

test('backup: a brain without git or remote does what it can', () => {
  assert.deepEqual(backup(mkdtempSync(join(tmpdir(), 'brain-nogit-'))), { committed: null, pushed: false, refused: null })
  const local = mkdtempSync(join(tmpdir(), 'brain-local-'))
  git(local, 'init', '-q')
  identity(local)
  note(local, 'x.md', '# X\n')
  const { committed, pushed } = backup(local)
  assert.ok(committed)
  assert.equal(pushed, false)
})
