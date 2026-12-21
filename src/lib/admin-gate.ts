/**
 * Whether /admin may be served at all.
 *
 * Development and tests include admin routes. Production builds include
 * them only when the deployment sets ADMIN_AUTH_READY=1.
 */
export function adminGateDecision(env: {
  nodeEnv?: string
  adminAuthReady?: string
}): 'allow' | 'not_found' {
  if (env.adminAuthReady === '1') return 'allow'
  if (env.nodeEnv === 'development' || env.nodeEnv === 'test') return 'allow'
  return 'not_found'
}
