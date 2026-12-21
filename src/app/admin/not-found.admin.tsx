/**
 * A logged-out visitor's 404 inside /admin (spec 4b §4.1). Without this boundary the server sent
 * an empty body and the client drew the 404 (measured 2026-10-03; the trap (site)/not-found.tsx
 * exists for). It is the root 404, so nothing of the panel is in it.
 */
export { default } from '../not-found'
