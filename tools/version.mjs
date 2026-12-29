// Отпечатък от всички файлове на приложението (без самия sw.js)
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

export const DOCS = fileURLToPath(new URL('../docs/', import.meta.url))

export function appFiles() {
  return readdirSync(DOCS, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(DOCS, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .filter((file) => file !== 'sw.js')
    .sort()
}

export function version() {
  const hash = createHash('sha256')
  for (const file of appFiles()) hash.update(file).update(readFileSync(join(DOCS, file)))
  return hash.digest('hex').slice(0, 12)
}
