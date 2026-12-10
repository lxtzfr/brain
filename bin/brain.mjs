#!/usr/bin/env node
const args = process.argv.slice(2)

// Hooks run on every prompt, session start and reply: they load their own small modules, never the whole CLI.
const hookName = args[0] === 'hook' && args[1] && !args[1].startsWith('--') ? args[1] : null
if (hookName && ['prompt', 'session', 'stop'].includes(hookName)) {
  const { runHook } = await import('../lib/hook.mjs')
  await runHook(hookName, { json: args.includes('--json'), user: args.includes('--user') })
} else {
  const { main } = await import('../lib/cli.mjs')
  const { BrainError, log } = await import('../lib/errors.mjs')
  const { DaemonError } = await import('../src/my-stack/daemon/daemon.mjs')
  main(args).catch((error) => {
    if (error instanceof BrainError || error instanceof DaemonError) log(error.message)
    else console.error(error)
    process.exitCode = 1
  })
}
