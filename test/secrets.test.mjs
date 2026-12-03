import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { writeManifest } from '../lib/home.mjs'
import { lint } from '../lib/lint.mjs'
import { loadNotes } from '../lib/notes.mjs'
import { pkg } from '../lib/package.mjs'
import { findSecrets, stagedSecrets } from '../lib/secrets.mjs'
import { sync } from '../lib/sync.mjs'

// Built at run time: a literal token in this public repo would trip secret scanners.
const fake = {
  github: `gh${'p'}_${'a1B2'.repeat(9)}`,
  aws: `AK${'IA'}${'Q'.repeat(16)}`,
  sk: `s${'k'}-ant-${'x9'.repeat(15)}`,
  key: `-----BEGIN ${'OPENSSH'} PRIVATE KEY-----`,
}

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf-8' }).trim()

test('findSecrets: known formats, URL credentials, assigned values; never shows the value', () => {
  const text = [
    `token ${fake.github}`,
    fake.aws,
    `ANTHROPIC_API_KEY=${fake.sk}`,
    fake.key,
    'db: postgres://app:S3cretPass@db.example.com/app',
    'password: hunter2024x',
  ].join('\n')
  const found = findSecrets(text)
  assert.deepEqual(found.map((f) => [f.line, f.kind]), [
    [1, 'GitHub token'], [2, 'AWS access key'], [3, 'API key (sk-)'], [4, 'private key'], [5, 'URL with a password'],
    [6, 'password value'],
  ])
  for (const { preview } of found) assert.ok(preview.length <= 5)
})

test('findSecrets: vault references, placeholders and prose pass', () => {
  const text = [
    'token: svc/github.com/me@example.com#DEPLOY',
    'password: <the admin password>',
    'api_key: $API_KEY',
    'secret: ********',
    'The token expires after a while, rotate it monthly.',
    'mot de passe: dans le coffre',
    'https://example.com/docs',
  ].join('\n')
  assert.deepEqual(findSecrets(text), [])
})

test('lint flags a secret in a note as an error', () => {
  const home = mkdtempSync(join(tmpdir(), 'brain-secret-'))
  writeFileSync(join(home, 'leak.md'), `---\nsummary: s\n---\n# Leak\n${fake.github}\n`)
  const [issue] = lint(home, loadNotes(home))
  assert.equal(issue.level, 'error')
  assert.match(issue.message, /^line 5: possible GitHub token \(ghp_…\)/)
  assert.ok(!issue.message.includes(fake.github))
})

test('pre-commit: installed by sync, finds staged secrets, never replaces a foreign hook', () => {
  const home = mkdtempSync(join(tmpdir(), 'brain-precommit-'))
  git(home, 'init', '-q')
  writeManifest(home, { brain: pkg.version, files: {} })
  sync(home)
  const hook = join(home, '.git/hooks/pre-commit')
  assert.match(readFileSync(hook, 'utf-8'), /exec brain secrets --staged/)

  writeFileSync(join(home, 'ok.md'), '# fine\n')
  writeFileSync(join(home, 'bad.md'), `key ${fake.aws}\n`)
  git(home, 'add', 'ok.md', 'bad.md')
  assert.deepEqual(stagedSecrets(home).map((s) => [s.rel, s.line, s.kind]), [['bad.md', 1, 'AWS access key']])

  writeFileSync(hook, '#!/bin/sh\necho mine\n')
  sync(home)
  assert.equal(readFileSync(hook, 'utf-8'), '#!/bin/sh\necho mine\n')
  assert.ok(existsSync(hook))
})
