import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const CSS_PATH = 'src/styles/fonts.css'
const css = readFileSync(CSS_PATH, 'utf8')

/**
 * The font rules are the one place a build-time fetch or a bare (unlicensed)
 * font file could creep back in. Both failed once on other projects: the
 * scaffold's `next/font/google` cannot be fetched from Iran, and an OFL file
 * silently failed to copy and shipped bare. So: every `url(...)` resolves to
 * a file on disk, every family directory carries its licence, and the only
 * family declared is the one the design chose.
 */
describe('self-hosted fonts', () => {
  const urls = [...css.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1].replace(/^['"]|['"]$/g, ''))

  it('declares at least the three Estedad weights, Arabic and Latin', () => {
    expect(urls.length).toBeGreaterThanOrEqual(6)
    for (const w of ['400', '500', '700']) {
      expect(urls.some((u) => u.includes(`estedad-arabic-${w}-normal.woff2`))).toBe(true)
      expect(urls.some((u) => u.includes(`estedad-latin-${w}-normal.woff2`))).toBe(true)
    }
  })

  it('resolves every url() to a file on disk', () => {
    for (const u of urls) {
      const p = resolve(dirname(CSS_PATH), u)
      expect(existsSync(p), `${u} → ${p}`).toBe(true)
    }
  })

  it('ships the OFL beside every family directory it uses', () => {
    const dirs = new Set(urls.map((u) => dirname(resolve(dirname(CSS_PATH), u))))
    expect(dirs.size).toBeGreaterThan(0)
    for (const d of dirs) {
      expect(existsSync(join(d, 'OFL.txt')), `${d}/OFL.txt`).toBe(true)
      expect(readFileSync(join(d, 'OFL.txt'), 'utf8')).toMatch(/SIL OPEN FONT LICENSE/i)
    }
  })

  it('declares Estedad and no other family', () => {
    const families = new Set([...css.matchAll(/font-family:\s*'([^']+)'/g)].map((m) => m[1]))
    expect([...families]).toEqual(['Estedad'])
  })

  it('has no leftover font directories', () => {
    expect(readdirSync('src/app/fonts').sort()).toEqual(['estedad'])
  })

  it('never loads a font from Google', () => {
    const globals = readFileSync('src/app/globals.css', 'utf8')
    const layout = readFileSync('src/app/layout.tsx', 'utf8')
    for (const s of [css, globals, layout]) {
      expect(s).not.toMatch(/next\/font\/google|fonts\.googleapis|fonts\.gstatic/)
    }
  })

  it('sets the body to Estedad with a system fallback', () => {
    const globals = readFileSync('src/app/globals.css', 'utf8')
    expect(globals).toMatch(/font-family:\s*'Estedad',\s*system-ui,\s*sans-serif/)
    expect(globals).not.toMatch(/Vazirmatn|Lalezar|--font-display/)
  })
})
