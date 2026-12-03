#!/usr/bin/env node
// A small CLI for a tool that has no official one: `node tools/<tool>.mjs <command> [args]`, JSON on stdout.
// Copied and filled in by the brain-connect skill. No dependency; the token is read at run time, never stored here.
import { execSync } from 'node:child_process'

// --- Fill these in ----------------------------------------------------------------------------------------------
const TOOL = 'example'
const API = 'https://api.example.com/v1'
const TOKEN_ENV = 'EXAMPLE_TOKEN' // set by the owner, or read from the vault below
const VAULT_COMMAND = '' // e.g. 'bw get password "svc/api.example.com/me@example.com"', 'op read op://Private/Example/token'
const authHeaders = (token) => ({ Authorization: `Bearer ${token}` })

const commands = {
  // The access check sources.md runs: cheap, read-only.
  check: () => request('GET', '/me'),
  // One command per read the owner needs, e.g.:
  // projects: () => request('GET', '/projects'),
  // project: (id) => request('GET', `/projects/${encodeURIComponent(id)}`),
}
// ----------------------------------------------------------------------------------------------------------------

function token() {
  if (process.env[TOKEN_ENV]) return process.env[TOKEN_ENV]
  if (!VAULT_COMMAND) fail(`set ${TOKEN_ENV}`)
  try {
    return execSync(VAULT_COMMAND, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  } catch {
    fail(`could not read the token from the vault (unlocked? \`${VAULT_COMMAND.split(' ')[0]} status\`), or set ${TOKEN_ENV}`)
  }
}

async function request(method, path, body) {
  let response
  try {
    response = await fetch(`${API}${path}`, {
      method,
      headers: { ...authHeaders(token()), Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    })
  } catch (error) {
    fail(`${method} ${path}: ${error.cause?.code ?? error.name}: ${error.cause?.message ?? error.message}`)
  }
  const text = await response.text()
  if (!response.ok) fail(`${method} ${path}: HTTP ${response.status} ${text.slice(0, 300)}`)
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

function fail(message) {
  console.error(`[${TOOL}] ${message}`)
  process.exit(1)
}

const [name, ...args] = process.argv.slice(2)
if (!commands[name]) fail(`usage: node ${process.argv[1]} <${Object.keys(commands).join('|')}>`)
const result = await commands[name](...args)
console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2))
