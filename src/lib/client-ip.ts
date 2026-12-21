import { isIP } from 'node:net'

/**
 * The visitor's address, for the logs only (spec 4b §3.3). Read from the one header the deploy
 * names in `TRUSTED_IP_HEADER`, once a test request has shown which header Arvan and Liara set;
 * unset, null. The value must be exactly one IPv4 or IPv6 address: a list (`X-Forwarded-For`'s
 * shape, whose left end the visitor writes) or anything else is null, never parsed. Never used
 * for a decision: one carrier IP is thousands of subscribers (CGNAT).
 */
export function clientIp(headers: { get(name: string): string | null }, headerName: string | undefined): string | null {
  const name = headerName?.trim()
  if (!name) return null
  const value = headers.get(name)?.trim()
  if (!value || value.length > 45 || isIP(value) === 0) return null
  return value
}
