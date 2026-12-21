import { describe, it, expect } from 'vitest'
import { clientIp } from '../client-ip'

const h = (values: Record<string, string>) => new Headers(values)

// Spec 4b §3.3: one named header, one address, or null.
describe('clientIp', () => {
  it('is null until the deploy names a header', () => {
    expect(clientIp(h({ 'x-real-ip': '198.51.100.23' }), undefined)).toBeNull()
    expect(clientIp(h({ 'x-real-ip': '198.51.100.23' }), '  ')).toBeNull()
  })

  it('reads one IPv4 or IPv6 address from the named header only', () => {
    expect(clientIp(h({ 'x-real-ip': '198.51.100.23' }), 'X-Real-IP')).toBe('198.51.100.23')
    expect(clientIp(h({ 'x-real-ip': ' 2001:db8::1 ' }), 'x-real-ip')).toBe('2001:db8::1')
    expect(clientIp(h({ 'x-forwarded-for': '198.51.100.23' }), 'x-real-ip')).toBeNull()
  })

  it('never parses a list and never keeps junk', () => {
    for (const value of ['203.0.113.9, 198.51.100.23', 'unknown', '999.1.1.1', '<script>', '1'.repeat(46)]) {
      expect(clientIp(h({ 'x-real-ip': value }), 'x-real-ip')).toBeNull()
    }
  })
})
