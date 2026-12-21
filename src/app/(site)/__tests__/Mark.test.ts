import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { LOTUS } from '../Mark'

/**
 * Three copies of one drawing: the master SVG beside the logo, the favicon
 * (Next's `icon.svg` convention) and the inline component that takes
 * `currentColor`. They drift the moment someone retouches one — this holds
 * the nine path strings equal across all three.
 */
const paths = (svg: string) => [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1])

describe('the lotus mark', () => {
  it('is the same nine paths in the master file, the favicon and the component', () => {
    const master = paths(readFileSync('src/orkide-mark.svg', 'utf8'))
    const icon = paths(readFileSync('src/app/icon.svg', 'utf8'))
    const component = LOTUS.map((p) => p.d)
    expect(master).toHaveLength(9)
    expect(icon).toEqual(master)
    expect(component).toEqual(master)
  })

  it('is drawn from the logo — every path starts at the lotus base (600 575)', () => {
    for (const p of LOTUS) expect(p.d.startsWith('M600 575')).toBe(true)
  })

  it('carries no gradient, text or fixed colour in the component', () => {
    const src = readFileSync('src/app/(site)/Mark.tsx', 'utf8')
    expect(src).not.toMatch(/linearGradient|<text|#5B2D82|#5b2d82/)
    expect(src).toMatch(/currentColor/)
  })

  it('draws the favicon in the site accent — the header mark follows the site colour', () => {
    expect(readFileSync('src/app/icon.svg', 'utf8')).toMatch(/fill="#101D6B"/)
  })
})
