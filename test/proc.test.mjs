import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

// A process started without windowsHide opens a console window on Windows, flashing every time the daemon runs git.
test('every process is started through lib/proc.mjs, which hides its window', () => {
  const lib = join(import.meta.dirname, '..', 'lib')
  const direct = readdirSync(lib).filter((f) => f.endsWith('.mjs') && f !== 'proc.mjs' && readFileSync(join(lib, f), 'utf-8').includes('child_process'))
  assert.deepEqual(direct, [])
  assert.match(readFileSync(join(lib, 'proc.mjs'), 'utf-8'), /windowsHide: true/)
})
