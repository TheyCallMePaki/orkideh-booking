/**
 * Latin digits in every output string, placeholder and message — Persian and
 * Arabic-Indic digits are accepted on INPUT only, and normalised there.
 *
 * Why a source sweep and not a render test: a Persian digit in a placeholder
 * or an error message reaches the screen through a component whose own test
 * happily asserts the wrong output (CONTEXT.md, «Persian, RTL and copy»). The
 * cheapest guard is to refuse the character in the source, outside comments,
 * anywhere under src/app/ and src/lib/. Test files are excluded — they feed
 * Persian digits IN on purpose. The booking module is out of scope: it owns
 * the digit tables that do the normalising.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { stripComments, walk } from './sweep'

const ROOTS = ['app', 'lib'].map((d) => join(process.cwd(), 'src', d))
const WRONG_SCRIPT_DIGIT = /[۰-۹٠-٩]/

/** 1-indexed line numbers whose code (not comments) carries a wrong-script digit. */
export function offendingLines(source: string): number[] {
  const lines = stripComments(source).split('\n')
  const out: number[] = []
  lines.forEach((line, i) => { if (WRONG_SCRIPT_DIGIT.test(line)) out.push(i + 1) })
  return out
}

describe('no Persian or Arabic-Indic digit in src/app or src/lib source', () => {
  const files = ROOTS
    .flatMap((r) => walk(r))
    .filter((f) => /\.(ts|tsx)$/.test(f) && !f.split(sep).includes('__tests__'))

  it('sweeps at least the admin screens', () => {
    expect(files.some((f) => f.includes(join('app', 'admin')))).toBe(true)
  })

  for (const file of files) {
    const rel = relative(process.cwd(), file)
    it(`${rel} keeps Latin digits`, () => {
      const lines = offendingLines(readFileSync(file, 'utf8'))
      expect(
        lines,
        `${rel} has a Persian/Arabic-Indic digit on line(s) ${lines.join(', ')} — ` +
        `output strings use Latin digits; Persian is accepted on input only.`,
      ).toEqual([])
    })
  }
})

describe('the sweep itself', () => {
  it('ignores digits inside comments but not inside code', () => {
    expect(offendingLines(`// ۲۰ in a comment\nconst a = '۲۰'\n/* ۳۰ */ const b = 1`)).toEqual([2])
  })

  it('does not treat a URL inside a string as a comment', () => {
    expect(offendingLines(`const u = 'https://x.ir/۲۰'`)).toEqual([1])
  })
})
