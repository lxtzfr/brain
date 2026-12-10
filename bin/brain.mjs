#!/usr/bin/env node
const args = process.argv.slice(2)

// The user-level prompt hook runs on every prompt of every project: it loads its own small module, never the whole CLI.
if (args.join(' ') === 'hook prompt --user') {
  const { runUserPromptHook } = await import('../lib/live.mjs')
  await runUserPromptHook()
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
