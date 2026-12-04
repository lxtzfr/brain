import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { cacheDir as daemonCacheDir } from '../src/my-stack/daemon/daemon.mjs'
import { BrainError } from './errors.mjs'

export const MANIFEST = '.brain/manifest.json'
export const defaultHome = () => join(homedir(), 'brain')
export const isHome = (dir) => existsSync(join(dir, MANIFEST))

// Per machine, never in the brain: what differs from one machine to the next (where the brain and the clones are, the
// daemon's port and schedule), and what the machine caches (update check, daemon logs).
export const configDir = () => process.env.BRAIN_CONFIG_DIR ?? join(homedir(), '.config', 'brain')
// The cache folder every local daemon uses (`$XDG_CACHE_HOME`, else `~/.cache`), unless $BRAIN_CACHE_DIR moves it.
export const cacheDir = () => process.env.BRAIN_CACHE_DIR ?? daemonCacheDir('brain')

const configFile = () => join(configDir(), 'config.json')
// PowerShell's Set-Content / Out-File may start the file with a BOM, which JSON.parse refuses.
const readConfigFile = () => JSON.parse(readFileSync(configFile(), 'utf-8').replace(/^﻿/, ''))

/** ~/.config/brain/config.json: `codeRoots`, `port`, `schedule`, `remoteControl`...; {} when missing or unreadable. */
export function machineConfig() {
  try {
    return readConfigFile()
  } catch {
    return {}
  }
}

/** Sets `key` in ~/.config/brain/config.json, the rest kept; refuses to overwrite a file it cannot read. */
export function setMachineConfig(key, value) {
  let config = {}
  if (existsSync(configFile())) {
    try {
      config = readConfigFile()
    } catch (error) {
      throw new BrainError(`${configFile()} is not valid JSON (${error.message}): fix it first`)
    }
  }
  mkdirSync(configDir(), { recursive: true })
  writeFileSync(configFile(), `${JSON.stringify({ ...config, [key]: value }, null, 2)}\n`, 'utf-8')
  return configFile()
}

// Where this machine's brain is, so a session in any folder finds it (`brain init` / `sync` write it).
const rememberedFile = () => join(configDir(), 'home')

export function rememberHome(home) {
  mkdirSync(configDir(), { recursive: true })
  writeFileSync(rememberedFile(), `${resolve(home)}\n`, 'utf-8')
}

const rememberedHome = () => (existsSync(rememberedFile()) ? readFileSync(rememberedFile(), 'utf-8').trim() : null)

/**
 * The brain folder: the nearest one above `start`, else $BRAIN_HOME, else the one this machine remembers, else
 * ~/brain; null when none exists.
 */
export function findHome(start = process.cwd()) {
  let dir = resolve(start)
  for (;;) {
    if (isHome(dir)) return dir
    const up = dirname(dir)
    if (up === dir) break
    dir = up
  }
  for (const candidate of [process.env.BRAIN_HOME, rememberedHome(), defaultHome()]) {
    if (candidate && isHome(resolve(candidate))) return resolve(candidate)
  }
  return null
}

export function requireHome(start) {
  const home = findHome(start)
  if (!home) throw new BrainError('no brain found here, in $BRAIN_HOME or ~/brain: create one with `brain init [dir]`')
  return home
}

export function readManifest(home) {
  const file = join(home, MANIFEST)
  if (!existsSync(file)) return { brain: null, files: {} }
  return { files: {}, ...JSON.parse(readFileSync(file, 'utf-8')) }
}

export function writeManifest(home, manifest) {
  const file = join(home, MANIFEST)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`, 'utf-8')
}
