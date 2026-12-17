import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

const SRC_ROOT = fileURLToPath(new URL('../../src/', import.meta.url))

/** Recursively lists .ts files below a directory. */
function tsFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true })
  return entries.flatMap((entry) => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      return tsFiles(full)
    }
    return entry.name.endsWith('.ts') ? [full] : []
  })
}

/** Extracts every static import/export source of a file. */
function importSources(file: string): string[] {
  const text = readFileSync(file, 'utf8')
  return [...text.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((match) => match[1] ?? '')
}

describe('import direction (F3)', () => {
  it('never imports infrastructure from presentation or application', () => {
    const offenders: string[] = []
    for (const layer of ['presentation', 'application']) {
      for (const file of tsFiles(join(SRC_ROOT, layer))) {
        for (const source of importSources(file)) {
          if (source.startsWith('infrastructure/') || source.includes('/infrastructure/')) {
            offenders.push(`${file} -> ${source}`)
          }
        }
      }
    }
    assert.deepEqual(offenders, [])
  })

  it('does not leave the src tree empty-handed (sanity)', () => {
    const files = tsFiles(SRC_ROOT)
    assert.ok(files.length >= 10, `expected a real source tree, found ${files.length} files`)
    assert.ok(files.some((file) => file.includes('presentation')))
    assert.ok(files.some((file) => file.includes('application')))
  })
})
