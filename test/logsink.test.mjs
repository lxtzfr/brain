import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { cleanLines, createLogSink } from '../lib/logsink.mjs'

const dir = () => mkdtempSync(join(tmpdir(), 'brain-logsink-'))
const frame = (capacity) =>
  `\x1b[2J\x1b[H\x1b[1mRemote Control\x1b[0m\r\n█▀▀▀█ ▄▄\r\nCapacity: ${capacity}/32\r\n\x1b[2mspace to show QR code\x1b[0m\r\n\x1b]8;;https://claude.ai/code\x07link\x1b]8;;\x07\r\n`

test('cleanLines: ANSI, OSC links, QR blocks and blank lines are gone', () => {
  assert.deepEqual(cleanLines(frame(0)), ['Remote Control', 'Capacity: 0/32', 'space to show QR code', 'link'])
})

test('cleanLines: a cursor move splits what a redraw wrote on one line', () => {
  assert.deepEqual(cleanLines('one\x1b[2;1Htwo'), ['one', 'two'])
})

test('sink: a redrawn screen is logged once, a changed line again', () => {
  const file = join(dir(), 'x.log')
  const sink = createLogSink(file)
  for (let i = 0; i < 50; i++) sink.write(frame(0))
  sink.write(frame(1))
  sink.write(frame(1))
  sink.write(frame(0))
  const lines = readFileSync(file, 'utf-8').trim().split('\n')
  assert.deepEqual(lines, ['Remote Control', 'Capacity: 0/32', 'space to show QR code', 'link', 'Capacity: 1/32', 'Capacity: 0/32'])
})

test('sink: a line cut between two chunks is joined, the unfinished one is flushed', () => {
  const file = join(dir(), 'x.log')
  const sink = createLogSink(file)
  sink.write('Ready: https://claude.ai/')
  sink.write('code?environment=env_1\nstill dra')
  assert.equal(readFileSync(file, 'utf-8'), 'Ready: https://claude.ai/code?environment=env_1\n')
  sink.flush()
  assert.match(readFileSync(file, 'utf-8'), /still dra\n$/)
})

test('sink: a marker is always written and the screen logged again after it', () => {
  const file = join(dir(), 'x.log')
  const sink = createLogSink(file)
  sink.write(frame(0))
  sink.mark('[brain] exited')
  sink.write(frame(0))
  assert.equal(readFileSync(file, 'utf-8').split('\n').filter((l) => l === 'Capacity: 0/32').length, 2)
})

test('sink: past the cap the file moves to .old.log and stays capped while running', () => {
  const folder = dir()
  const file = join(folder, 'x.log')
  const sink = createLogSink(file, { max: 200 })
  for (let i = 0; i < 100; i++) sink.line(`distinct line number ${'a'.repeat(i % 7)}${'b'.repeat(i)}`)
  assert.ok(existsSync(join(folder, 'x.old.log')))
  assert.ok(statSync(file).size <= 200 + 200)
})

test('sink: an unwritable path never throws', () => {
  const sink = createLogSink(join(dir(), 'x.log', 'nope', '\0'))
  assert.doesNotThrow(() => sink.line('hello'))
})
