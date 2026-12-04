#!/usr/bin/env node
import { main } from '../lib/cli.mjs'
import { BrainError, log } from '../lib/errors.mjs'
import { DaemonError } from '../src/my-stack/daemon/daemon.mjs'

main(process.argv.slice(2)).catch((error) => {
  if (error instanceof BrainError || error instanceof DaemonError) log(error.message)
  else console.error(error)
  process.exitCode = 1
})
