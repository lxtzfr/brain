import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PKG_ROOT } from './package.mjs'
import { compareVersions } from './version.mjs'

/** CHANGELOG.md's `## x.y.z` sections: [{ version, text }], newest first as written. */
export function parseChangelog(markdown) {
  const sections = []
  for (const part of markdown.split(/^## /m).slice(1)) {
    const [heading, ...rest] = part.split('\n')
    const version = heading.match(/^\d+\.\d+\.\d+/)?.[0]
    if (version) sections.push({ version, text: rest.join('\n').trim() })
  }
  return sections
}

/** The sections after `from` up to `to` included: what an update brings. */
export function changesBetween(from, to, markdown = readChangelog()) {
  return parseChangelog(markdown).filter(
    ({ version }) => compareVersions(version, from) > 0 && compareVersions(version, to) <= 0,
  )
}

function readChangelog() {
  const file = join(PKG_ROOT, 'CHANGELOG.md')
  return existsSync(file) ? readFileSync(file, 'utf-8') : ''
}
