import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cacheDir } from './cache.mjs'

// Per machine: the last run, a cursor per session file (and `startedAt` on machines where a nightly job learned).
const stateFile = () => join(cacheDir(), 'learn.json')

export function readLearnState() {
  try {
    return JSON.parse(readFileSync(stateFile(), 'utf-8'))
  } catch {
    return { files: {} }
  }
}

export function writeLearnState(state) {
  mkdirSync(cacheDir(), { recursive: true })
  writeFileSync(stateFile(), `${JSON.stringify(state, null, 2)}\n`, 'utf-8')
}
