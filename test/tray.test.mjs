import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startTray, trayNotice, trayState } from '../lib/tray.mjs'

const job = (over) => ({ id: 'sync', title: 'Pull and save', state: 'idle', lastRun: null, ok: null, summary: null, ...over })
const now = Date.parse('2026-12-03T12:00:00Z')

test('tray state: running beats failed beats the last sync, the tooltip within the 63 characters Windows allows', () => {
  assert.deepEqual(trayState([job({ lastRun: now - 3 * 60_000, ok: true })], now), {
    type: 'state',
    icon: 'idle',
    tip: 'brain: Synced 3 min ago',
    status: 'Synced 3 min ago',
    jobs: [{ id: 'sync', title: 'Pull and save', running: false }],
  })
  const failed = trayState([job({ ok: false, summary: 'x'.repeat(200) })], now)
  assert.equal(failed.icon, 'error')
  assert.equal(failed.tip.length, 63)
  const busy = trayState([job({ ok: false }), job({ id: 'garden', title: 'Tidy', state: 'running' })], now)
  assert.equal(busy.icon, 'busy')
  assert.equal(busy.status, 'Tidy...')
  assert.equal(busy.jobs[1].running, true)
})

test('tray notices: a job that just failed after a success, a finished tidying; never a repeated failure', () => {
  const running = [job({ state: 'running', ok: true })]
  assert.equal(trayNotice(running, [job({ ok: false, summary: 'no network' })]).text, 'no network')
  assert.equal(trayNotice([job({ state: 'running', ok: false })], [job({ ok: false })]), null)
  assert.equal(trayNotice(running, [job({ ok: true })]), null)
  assert.equal(trayNotice([job({ id: 'garden', state: 'running' })], [job({ id: 'garden', ok: true })]).title, 'Brain tidied')
  assert.equal(trayNotice([job()], [job({ ok: false })]), null)
})

test('no tray outside Windows', () => {
  assert.equal(startTray('http://127.0.0.1:1', { log: () => {}, platform: 'linux' }), null)
})
