import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { dirname } from 'node:path'

// A log file fed by a TUI's output (`claude remote-control` redraws its whole screen over and over): lines are cleaned,
// a redraw of what was just logged is dropped, and the file is rotated in-process (we hold no handle between writes,
// so Windows lets us rename it, unlike a log a child process holds open).
export const SINK_MAX_BYTES = 1_000_000

const OSC = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g
// Cursor moves and erases redraw a screen: they separate lines. Anything else (colours...) just goes.
const CURSOR = /\x1b\[[0-9;?]*[A-HJKf]/g
const CSI = /\x1b\[[0-9;?]*[ -/]*[@-~]/g
// The QR code and frames: only blocks, box-drawing characters and spaces.
const DRAWING = /^[\s─-▟]*$/

/** The meaningful text lines of a chunk of terminal output (ANSI stripped, blank and drawing-only lines removed). */
export function cleanLines(text) {
  return text
    .replace(OSC, '')
    .replace(CURSOR, '\n')
    .replace(CSI, '')
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, (c) => (c === '\x0b' || c === '\x0c' ? '\n' : ''))
    .split(/\r\n|\r|\n/)
    .map((l) => l.trim())
    .filter((l) => l && !DRAWING.test(l))
}

// "Capacity: 0/32" and "Capacity: 1/32" are the same line changing: the slot is the text without its numbers.
const slotOf = (line) => line.replace(/\d+/g, '#')

/**
 * A sink for `file`: `write(chunk)` takes raw terminal output, `line(text)` one line of our own, `flush()` the unfinished
 * line. A line is written when it differs from the last one written in its slot (so "Capacity: 0/32" again after
 * "1/32" is kept, its redraws are not). `max`: the size past which the file moves to `<name>.old.log`.
 */
export function createLogSink(file, { max = SINK_MAX_BYTES } = {}) {
  const last = new Map()
  let pending = ''
  let size = null

  function append(text) {
    try {
      if (size === null) {
        mkdirSync(dirname(file), { recursive: true })
        try {
          size = statSync(file).size
        } catch {
          size = 0
        }
      }
      if (size > max) {
        renameSync(file, file.replace(/(\.log)?$/, '.old.log'))
        size = 0
      }
      appendFileSync(file, text)
      size += Buffer.byteLength(text)
    } catch {} // a log must never take the daemon down
  }

  const sink = {
    line(text) {
      const key = slotOf(text)
      if (last.get(key) === text) return
      last.set(key, text)
      if (last.size > 200) last.delete(last.keys().next().value)
      append(`${text}\n`)
    },
    write(chunk) {
      // The last piece may be a line still being drawn: kept for the next chunk.
      const text = pending + String(chunk)
      const cut = Math.max(text.lastIndexOf('\n'), text.lastIndexOf('\r'))
      pending = text.slice(cut + 1)
      for (const line of cleanLines(text.slice(0, cut + 1))) sink.line(line)
    },
    flush() {
      const rest = pending
      pending = ''
      for (const line of cleanLines(rest)) sink.line(line)
    },
    /** A marker line (start, exit): always written, and the redraws that follow are new again. */
    mark(text) {
      sink.flush()
      last.clear()
      append(`${text}\n`)
    },
  }
  return sink
}
