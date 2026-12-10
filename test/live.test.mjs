import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { promptHints } from '../lib/hook-prompt.mjs'
import { hasHooks } from '../lib/hooks.mjs'
import { userHooks, userSettingsFile } from '../lib/machine.mjs'
import { writeManifest } from '../lib/home.mjs'
import { pkg } from '../lib/package.mjs'
import { ownerSignal } from '../lib/signal.mjs'

// This machine's real setup stays out of the tests.
process.env.CLAUDE_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'brain-live-claude-'))
process.env.BRAIN_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'brain-live-config-'))
process.env.BRAIN_HOME = mkdtempSync(join(tmpdir(), 'brain-live-home-'))
delete process.env.BRAIN_JOB
writeManifest(process.env.BRAIN_HOME, { brain: pkg.version, files: {} })
const home = process.env.BRAIN_HOME
const elsewhere = mkdtempSync(join(tmpdir(), 'brain-live-repo-'))

test('ownerSignal: corrections, rules and preferences, in French and English', () => {
  for (const [text, kind] of [
    ['non . chaque repo a son ticket dans son repo', 'correction'],
    ['tu n\'as rien à toucher, sinon c’est la triche', 'correction'],
    ['arrête de faire des branches', 'correction'],
    ['pas comme ça, refais-le', 'correction'],
    ['normalement tu dois être autonome là-dessus', 'correction'],
    ['pourquoi tu as pas lancé les tests ?', 'correction'],
    ['No, that is the wrong folder, use the shared one', 'correction'],
    ['I told you to run the tests first', 'correction'],
    ['envoie jamais un mail sans mon accord', 'correction'],
    ['ajoute une règle pour les messages de merge', 'rule'],
    ['à l\'avenir, toujours vérifier les logs', 'rule'],
    ['From now on, commit messages in English', 'rule'],
    ['never push to main', 'rule'],
    ['je ne veux pas de retry automatique', 'preference'],
    ['je préfère pnpm', 'preference'],
    ["I'd rather keep it in one file", 'preference'],
  ]) assert.equal(ownerSignal(text), kind, text)
})

test('ownerSignal: requests, questions and pastes are not flagged', () => {
  for (const text of [
    'je veux un bouton pour exporter le json',
    'met plutot une barre en bas',
    'ça marche toujours pas, regarde les logs',
    'non',
    'si il arrete de faire le geste ca repart de zero',
    'deploy the API please',
    '/commit',
    '```\nnever push\n```\nfix this error',
    `${'a long brief that never ends '.repeat(40)}`,
    '',
  ]) assert.equal(ownerSignal(text), null, text)
})

test('prompt hook in the brain: the notes and the learning hint; the user-level one stays silent there', () => {
  mkdirSync(join(home, 'notes'), { recursive: true })
  writeFileSync(join(home, 'notes', 'deploy.md'), '---\nsummary: How the API deploys\n---\n# Deploy\n\nThe API deploys from CI.\n')
  const out = promptHints({ prompt: 'non, le deploy de l\'API passe par la CI', cwd: home })
  assert.match(out, /notes\/deploy\.md/)
  assert.match(out, /looks like a correction: .*brain-capture skill/)
  assert.equal(promptHints({ prompt: 'non, le deploy passe par la CI', cwd: join(home, 'notes') }, { user: true }), '', 'no double hint')
})

test('user-level prompt hook elsewhere: the hint only when the message looks durable, never the notes', () => {
  const hint = promptHints({ prompt: 'arrête de faire des commits sans me demander', cwd: elsewhere }, { user: true })
  assert.match(hint, /^\[brain\] this message looks like a correction: .*`brain capture/)
  assert.doesNotMatch(hint, /\n/)
  assert.equal(promptHints({ prompt: 'deploy the API please', cwd: elsewhere }, { user: true }), '')
  process.env.BRAIN_JOB = 'garden'
  assert.equal(promptHints({ prompt: 'never push to main', cwd: elsewhere }, { user: true }), '', 'a job is not the owner')
  delete process.env.BRAIN_JOB
})

test('user-level hooks: merged with the owner\'s settings, idempotent, removable, and kept off once uninstalled', () => {
  const file = userSettingsFile()
  const own = { model: 'opus', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'notify' }] }] } }
  writeFileSync(file, JSON.stringify(own))
  assert.match(userHooks(home), /^wrote/)
  const settings = JSON.parse(readFileSync(file, 'utf-8'))
  assert.equal(settings.model, 'opus')
  assert.deepEqual(settings.hooks.Stop, own.hooks.Stop)
  assert.deepEqual(settings.hooks.UserPromptSubmit[0].hooks[0].args.slice(1), ['hook', 'prompt', '--user'])
  assert.equal(userHooks(home), null, 'idempotent')
  assert.ok(hasHooks(file))

  assert.match(userHooks(home, { enabled: false }), /^removed/)
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf-8')), own)
  assert.equal(userHooks(home), null, 'a sync keeps them off')
  assert.ok(!hasHooks(file))
  assert.match(userHooks(home, { enabled: true }), /^wrote/)
})

test('user-level hooks: an unchanged settings file is never rewritten, a brain without Claude Code adds none', () => {
  const file = userSettingsFile()
  userHooks(home)
  writeFileSync(file, JSON.stringify(JSON.parse(readFileSync(file, 'utf-8'))))
  assert.equal(userHooks(home), null)
  assert.equal(readFileSync(file, 'utf-8').includes('\n'), false, 'the owner\'s formatting kept')
  writeFileSync(join(home, '.brain', 'config.json'), JSON.stringify({ agents: ['codex'] }))
  assert.match(userHooks(home), /^removed/)
  assert.ok(existsSync(file), 'the owner\'s settings file stays')
  writeFileSync(join(home, '.brain', 'config.json'), '{}')
})

test('brain hook prompt --user: the CLI prints the hint from stdin, and nothing on bad input', async () => {
  const { execFileSync } = await import('node:child_process')
  const cli = new URL('../bin/brain.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
  const hook = (input) => execFileSync(process.execPath, [cli, 'hook', 'prompt', '--user'], { input, encoding: 'utf-8' })
  assert.match(hook(JSON.stringify({ prompt: 'je préfère pnpm, toujours', cwd: elsewhere })), /looks like a preference/)
  assert.equal(hook('not json'), '')
})

test('user-level hooks: an older shell-form hook of ours is replaced, not doubled', () => {
  const file = userSettingsFile()
  writeFileSync(file, JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'brain hook prompt --user' }] }] } }))
  userHooks(home)
  const groups = JSON.parse(readFileSync(file, 'utf-8')).hooks.UserPromptSubmit
  assert.equal(groups.flatMap((g) => g.hooks).length, 1)
  assert.equal(groups[0].hooks[0].command, 'node')
})

test('brain hook prompt|session|stop: one entry for the brain\'s hooks, the notes hint', async () => {
  const { execFileSync } = await import('node:child_process')
  const cli = new URL('../bin/brain.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
  mkdirSync(join(home, 'notes'), { recursive: true })
  writeFileSync(join(home, 'notes', 'proxmox.md'), '---\nsummary: Homelab on Proxmox\n---\n# Proxmox\nproxmox homelab setup\n')
  const hook = (name, input, ...flags) => execFileSync(process.execPath, [cli, 'hook', name, ...flags], { input: JSON.stringify(input), encoding: 'utf-8', env: { ...process.env, BRAIN_HOME: home } })
  assert.match(hook('prompt', { prompt: 'proxmox homelab setup', cwd: home }), /notes\/proxmox\.md - Homelab on Proxmox/)
})

test('the prompt hook loads no git, daemon or CLI module (it runs on every prompt)', async () => {
  const { readFileSync } = await import('node:fs')
  const lib = new URL('../lib/', import.meta.url)
  const seen = new Set()
  const walk = (file) => {
    if (seen.has(file)) return
    seen.add(file)
    for (const [, spec] of readFileSync(new URL(file, lib), 'utf-8').matchAll(/^import .* from '\.\/(.+?)'/gm)) walk(spec)
  }
  walk('hook-prompt.mjs')
  walk('hook.mjs')
  for (const heavy of ['cli.mjs', 'proc.mjs', 'backup.mjs', 'version.mjs', 'status.mjs', 'daemon.mjs']) assert.ok(!seen.has(heavy), heavy)
})
