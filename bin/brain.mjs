#!/usr/bin/env node
import { main } from '../lib/cli.mjs'
import { BrainError, log } from '../lib/errors.mjs'

main(process.argv.slice(2)).catch((error) => {
  if (error instanceof BrainError) log(error.message)
  else console.error(error)
  process.exitCode = 1
})
