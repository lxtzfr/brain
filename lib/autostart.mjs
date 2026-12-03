import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Starting the daemon at login, without admin rights: a Startup-folder script on Windows (`schtasks /sc onlogon`
// needs an elevated shell), a LaunchAgent on macOS, a systemd user service on Linux.
const CLI = fileURLToPath(new URL('../bin/brain.mjs', import.meta.url))
const userHome = () => process.env.BRAIN_USER_HOME ?? homedir()
const LABEL = 'com.github.lxtzfr.brain'

/** The login item's file for this OS, and its content. */
export function autostartEntry(platform = process.platform) {
  const node = process.execPath
  if (platform === 'win32') {
    const appData = process.env.BRAIN_USER_HOME ? join(userHome(), 'AppData', 'Roaming') : process.env.APPDATA
    const q = (s) => `""${s}""`
    // Window style 0: no console flashing at login. `daemon start` returns once the detached daemon answers.
    return {
      file: join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'brain-daemon.vbs'),
      content: `Set shell = CreateObject("WScript.Shell")\r\nshell.Run "${q(node)} ${q(CLI)} daemon start", 0, False\r\n`,
    }
  }
  if (platform === 'darwin') {
    const xml = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    return {
      file: join(userHome(), 'Library', 'LaunchAgents', `${LABEL}.plist`),
      content: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array><string>${xml(node)}</string><string>${xml(CLI)}</string><string>daemon</string><string>run</string></array>
  <key>RunAtLoad</key><true/>
</dict>
</plist>
`,
    }
  }
  return {
    file: join(userHome(), '.config', 'systemd', 'user', 'brain.service'),
    content: `[Unit]
Description=brain daemon (viewer and scheduled jobs)

[Service]
ExecStart="${node}" "${CLI}" daemon run
Restart=on-failure

[Install]
WantedBy=default.target
`,
  }
}

export const autostartEnabled = () => existsSync(autostartEntry().file)

/** Writes the login item (systemd: also enables it); returns its file. */
export function enableAutostart() {
  const { file, content } = autostartEntry()
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content, 'utf-8')
  if (process.platform === 'linux') systemctl('enable', 'brain.service')
  return file
}

export function disableAutostart() {
  const { file } = autostartEntry()
  if (process.platform === 'linux') systemctl('disable', 'brain.service')
  rmSync(file, { force: true })
  return file
}

function systemctl(...args) {
  try {
    execFileSync('systemctl', ['--user', ...args], { stdio: 'ignore' })
  } catch {} // no systemd: the file is there for when it is
}
