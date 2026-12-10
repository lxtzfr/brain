import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { BrainError } from './errors.mjs'
import { PKG_ROOT } from './package.mjs'

// Forward slashes: the same path whatever shell or exec form reads it.
export const CLI_PATH = join(PKG_ROOT, 'bin', 'brain.mjs').replaceAll('\\', '/')

// `brain hook ...` (through the shell) or `node <path>/brain.mjs hook ...` (exec form).
const isOurs = (hook) => /(^brain|brain\.mjs) hook\b/.test([hook.command, ...(hook.args ?? [])].join(' '))

/**
 * Adds (or fixes) brain's hooks in an agent's hooks file, keeping every other setting and hook; `enabled: false` takes
 * them out. Claude Code and Gemini CLI settings and Codex's hooks.json share the `hooks` shape. An event's command is a
 * shell command line, or the brain's arguments (an array: exec form, `node <this CLI> ...args`, no shell nor `brain`
 * shim, about 250 ms less on Windows, its path rewritten by every sync). The file is written only
 * when its settings change (never just reformatted); `removeEmpty`: deleted once it holds nothing else (a brain's own
 * file, never the owner's user settings). Returns whether it changed.
 */
export function setHooks(file, { events, timeoutMs }, enabled, { removeEmpty = false } = {}) {
  if (!enabled && !existsSync(file)) return false
  let settings = {}
  if (existsSync(file)) {
    try {
      settings = JSON.parse(readFileSync(file, 'utf-8').replace(/^﻿/, ''))
    } catch (error) {
      throw new BrainError(`${file} is not valid JSON (${error.message}): fix it, then run the command again`)
    }
  }
  const before = JSON.stringify(settings)
  settings.hooks ??= {}
  for (const [event, command] of Object.entries(events)) {
    const groups = settings.hooks[event] ?? []
    if (!enabled) {
      const kept = groups.map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => !isOurs(h)) })).filter((g) => g.hooks.length)
      if (kept.length) settings.hooks[event] = kept
      else delete settings.hooks[event]
      continue
    }
    settings.hooks[event] = groups
    const wanted = { type: 'command', ...(typeof command === 'string' ? { command } : { command: 'node', args: [CLI_PATH, ...command] }), ...(timeoutMs ? { name: 'brain', timeout: timeoutMs } : {}) }
    let found = false
    for (const group of groups) {
      group.hooks = (group.hooks ?? []).flatMap((hook) => (!isOurs(hook) ? [hook] : found ? [] : ((found = true), [wanted])))
    }
    settings.hooks[event] = groups.filter((group) => group.hooks.length)
    if (!found) settings.hooks[event].push({ hooks: [wanted] })
  }
  if (Object.keys(settings.hooks).length === 0) delete settings.hooks
  if (JSON.stringify(settings) === before) return false
  if (!enabled && removeEmpty && Object.keys(settings).length === 0) {
    rmSync(file) // held only brain's hooks
    return true
  }
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`, 'utf-8')
  return true
}

/** Whether an agent's hooks file holds brain's hooks (false when missing or unreadable). */
export function hasHooks(file) {
  try {
    const { hooks = {} } = JSON.parse(readFileSync(file, 'utf-8').replace(/^﻿/, ''))
    return Object.values(hooks).some((groups) => groups.some((g) => (g.hooks ?? []).some(isOurs)))
  } catch {
    return false
  }
}
