import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { walk } from './sweep'

/**
 * A client component that imports a value from a server module pulls that module, and the
 * database driver behind it, into the browser bundle (CONTEXT §Next.js 16). These may be imported
 * by a 'use client' file only with `import type`.
 */
const SERVER_ONLY = [
  '@/db', '@/lib/admin-forms', '@/lib/public-actions', '@/lib/error-log', '@/lib/admin-session',
  '@/modules/booking/auth/', '@/modules/booking/repo/', '@/modules/booking/otp/',
]
const IMPORT = /^import\s+(type\s+)?[^'"]*?from\s+['"]([^'"]+)['"]/gm

const clientFiles = walk(join(process.cwd(), 'src'))
  .filter((f) => /\.(ts|tsx)$/.test(f) && !f.split(sep).includes('__tests__'))
  .filter((f) => /^\s*['"]use client['"]/.test(readFileSync(f, 'utf8')))

describe('no client component imports a value from a server module', () => {
  it('finds the client components', () => { expect(clientFiles.length).toBeGreaterThan(5) })
  for (const file of clientFiles) {
    it(relative(process.cwd(), file), () => {
      const bad = [...readFileSync(file, 'utf8').matchAll(IMPORT)]
        .filter(([, typeOnly, from]) => !typeOnly && SERVER_ONLY.some((s) => from === s || from.startsWith(s)))
        .map(([line]) => line)
      expect(bad).toEqual([])
    })
  }
})
