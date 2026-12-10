import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cacheDir } from './home.mjs'

// Per machine: when learning started here (`startedAt`), the last run, and a cursor per session file.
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

/**
 * Records that learning starts now on this machine, once: sessions before it are never read unless asked (`--since`),
 * so turning learning on does not pour weeks of sessions into the inbox. Returns the state.
 */
export function startLearning(now = Date.now()) {
  if (existsSync(stateFile())) return readLearnState()
  const state = { startedAt: new Date(now).toISOString(), files: {} }
  writeLearnState(state)
  return state
}
