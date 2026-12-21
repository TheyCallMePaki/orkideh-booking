import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const css = readFileSync('src/styles/tokens.css', 'utf8')
const token = (name: string) => css.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6});`, 'i'))?.[1]?.toLowerCase()

/** WCAG 2 contrast ratio of two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('lapis tokens', () => {
  it('declares color-scheme: light — without it a dark phone inverts the form controls', () => {
    expect(css).toMatch(/color-scheme:\s*light/)
  })

  it('has no dark mode, deliberately', () => {
    expect(css).not.toMatch(/prefers-color-scheme/)
  })

  it('defines every token the design depends on', () => {
    for (const t of ['--ground', '--ink', '--soft', '--accent', '--accent-deep', '--on-accent', '--on-field',
                     '--panel', '--line', '--line-strong', '--link-line', '--muted', '--placeholder',
                     '--danger', '--radius', '--radius-lg']) {
      expect(css).toContain(t)
    }
  })

  it('keeps the accent Iliya locked on 2026-09-30 — only he changes it, in chat', () => {
    expect(token('--accent')).toBe('#101d6b')
  })

  it('is the lapis set derived from #101d6b (option 1, 2026-09-30), not #200262, teal or پلوم', () => {
    const names = ['--ground', '--ink', '--soft', '--accent', '--accent-deep', '--on-accent', '--on-field',
                   '--panel', '--line', '--line-strong', '--link-line', '--muted', '--placeholder', '--danger']
    expect(Object.fromEntries(names.map((n) => [n, token(n)]))).toEqual({
      '--ground': '#fcfdfe', '--ink': '#151923', '--soft': '#545b6a', '--accent': '#101d6b',
      '--accent-deep': '#060c46', '--on-accent': '#ffffff', '--on-field': '#dee6fa', '--panel': '#f5f7fb',
      '--line': '#e6e9f0', '--line-strong': '#7e8699', '--link-line': '#aebad8', '--muted': '#808695',
      '--placeholder': '#676d7c', '--danger': '#9b1c2e',
    })
  })

  it('passes AA on every pair the screens draw', () => {
    const t = (n: string) => token(n)!
    const text: [string, string][] = [
      ['--ink', '--ground'], ['--soft', '--ground'], ['--soft', '--panel'], ['--accent', '--ground'],
      ['--accent', '--panel'], ['--on-accent', '--accent'], ['--on-field', '--accent'],
      ['--on-accent', '--accent-deep'], ['--on-field', '--accent-deep'], ['--danger', '--ground'],
      ['--placeholder', '--ground'],
    ]
    for (const [f, b] of text) expect(contrast(t(f), t(b)), `${f} on ${b}`).toBeGreaterThanOrEqual(4.5)
    // Large text (the 34px week numerals) and UI edges (the input underline): 3:1.
    for (const [f, b] of [['--muted', '--ground'], ['--line-strong', '--ground']] as const) {
      expect(contrast(t(f), t(b)), `${f} on ${b}`).toBeGreaterThanOrEqual(3)
    }
  })
})

// Walks every .ts, .tsx and .css file under src/ (skipping __tests__
// directories, where this file and its neighbors legitimately mention the
// banned strings in assertions/comments) and refuses a Tailwind dark-mode
// variant or a dark-mode media query anywhere else. Tailwind v4's default
// strategy for that variant compiles straight into a media query keyed off
// the OS color scheme — this guard is what stops that from creeping back in
// via a copy-pasted scaffold page or a future component.
//
// The banned substrings are assembled at runtime (not spelled out literally
// here) so this guard's own source doesn't trip a repo-wide grep for the
// same substrings.
const TAILWIND_DARK_VARIANT = ['dark', ':'].join('')
const DARK_MEDIA_QUERY = ['prefers', 'color-scheme'].join('-')

function collectSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === '__tests__') continue
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      collectSourceFiles(full, out)
    } else if (/\.(tsx|ts|css)$/.test(entry)) {
      out.push(full)
    }
  }
  return out
}

describe('no dark mode anywhere under src/', () => {
  it('contains no Tailwind dark variant or dark-mode media query outside __tests__', () => {
    const offenders = collectSourceFiles('src').filter((file) => {
      const content = readFileSync(file, 'utf8')
      return content.includes(TAILWIND_DARK_VARIANT) || content.includes(DARK_MEDIA_QUERY)
    })
    expect(offenders).toEqual([])
  })
})
