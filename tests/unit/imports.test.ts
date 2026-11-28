/**
 * Vercel runs api/, server/ and shared/ as native Node ES modules, which need
 * explicit file extensions on relative imports. Vite resolves them without,
 * so a missing ".js" passes every local test and then takes production down.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(__dirname, '..', '..')
const files = ['api', 'server', 'shared'].flatMap((d) => readdirSync(join(ROOT, d)).filter((f) => f.endsWith('.ts')).map((f) => join(d, f)))

describe('server-side imports', () => {
  it('every runtime relative import names its .js file', () => {
    const bad: string[] = []
    for (const f of files) {
      const src = readFileSync(join(ROOT, f), 'utf8')
      for (const m of src.matchAll(/^(import|export)\s+(?!type\b)[^;]*?from\s+'(\.{1,2}\/[^']+)'/gms)) if (!m[2].endsWith('.js')) bad.push(`${f}: ${m[2]}`)
    }
    expect(bad).toEqual([])
  })
})
