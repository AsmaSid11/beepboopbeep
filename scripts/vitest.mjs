// Vitest loads itself twice, then fails, if Windows reports the drive as "c:" not "C:".
// Cursor and VS Code often do, so normalise every path before starting it.
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd().replace(/^[a-z]:/, (drive) => drive.toUpperCase())
process.chdir(root)
process.argv[1] = join(root, 'node_modules/vitest/vitest.mjs')
await import(pathToFileURL(process.argv[1]).href)
