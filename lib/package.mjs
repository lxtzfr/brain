import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PKG_ROOT = fileURLToPath(new URL('..', import.meta.url))
export const pkg = JSON.parse(readFileSync(join(PKG_ROOT, 'package.json'), 'utf-8'))

// A git clone (`pnpm link --global` from it) is a developer's: it is updated with git, never by npm.
export const isDevClone = () => existsSync(join(PKG_ROOT, '.git'))
