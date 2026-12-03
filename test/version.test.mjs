import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { changesBetween, parseChangelog } from '../lib/changelog.mjs'
import { pkg } from '../lib/package.mjs'
import { compareVersions, rawUrl } from '../lib/version.mjs'

test('compareVersions: numeric parts, a missing version is the oldest', () => {
  assert.equal(compareVersions('0.10.0', '0.9.9'), 1)
  assert.equal(compareVersions('1.2.3', '1.2.3'), 0)
  assert.equal(compareVersions(null, '0.1.0'), -1)
})

test('rawUrl: github shorthand, with or without a ref', () => {
  assert.equal(rawUrl('github:acme/brain', 'package.json'), 'https://raw.githubusercontent.com/acme/brain/main/package.json')
  assert.equal(rawUrl('github:acme/brain#next', 'x'), 'https://raw.githubusercontent.com/acme/brain/next/x')
  assert.equal(rawUrl('https://example.com/x.git', 'x'), null)
})

test('changelog: the sections an update brings', () => {
  const md = '# C\n\n## 0.3.0\n- c\n\n## 0.2.0\n- b\n\n## 0.1.0\n- a\n'
  assert.deepEqual(parseChangelog(md).map((s) => s.version), ['0.3.0', '0.2.0', '0.1.0'])
  assert.deepEqual(changesBetween('0.1.0', '0.3.0', md).map((s) => s.text), ['- c', '- b'])
})

test('release: CHANGELOG.md has a section for the package version', () => {
  const versions = parseChangelog(readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf-8')).map((s) => s.version)
  assert.equal(versions[0], pkg.version, 'bump package.json and CHANGELOG.md together')
})
