import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

describe('repository environment files', () => {
  it('ignores deployment configuration and keeps the local example trackable', () => {
    const rules = readFileSync('.gitignore', 'utf8').split(/\r?\n/)
    expect(rules).toContain('.env*')
    expect(rules).toContain('!.env.local.example')
    expect(rules.some((rule) => rule.startsWith('!.env.production'))).toBe(false)
  })
})
