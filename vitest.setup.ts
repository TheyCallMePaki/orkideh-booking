import '@testing-library/jest-dom/vitest'

/**
 * Node 26 (this project's pin) defines a global `localStorage`/`sessionStorage`
 * accessor that returns `undefined` (with an ExperimentalWarning) unless
 * `--localstorage-file` is passed on the CLI. Vitest's jsdom environment sees that global already
 * exists on `globalThis` and, to avoid clobbering real Node globals, skips
 * installing jsdom's own working `Storage` in its place — so any test that
 * touches real `localStorage`/`sessionStorage` (as opposed to a mock) gets
 * `undefined` instead of jsdom's implementation. `window` is aliased to
 * `globalThis` by vitest's jsdom setup, so patching one property fixes both
 * `localStorage` and `window.localStorage`.
 *
 * Swap in jsdom's real Storage instances (kept on `globalThis.jsdom.window`
 * regardless of what got copied onto `globalThis` itself) whenever running
 * under jsdom. Written to never *read* the existing `localStorage`
 * property — doing so is what triggers Node's warning — so this stays
 * silent, and it is harmless to re-apply if this gets fixed upstream:
 * `host.jsdom.window` is the one real Storage instance either way.
 */
type JsdomHost = typeof globalThis & { jsdom?: { window: { localStorage: Storage; sessionStorage: Storage } } }
const host = globalThis as JsdomHost
if (host.jsdom) {
  // `writable` so a test can swap in a throwing stub (e.g. a private-mode Storage) and put it back.
  Object.defineProperty(globalThis, 'localStorage', { value: host.jsdom.window.localStorage, configurable: true, writable: true })
  Object.defineProperty(globalThis, 'sessionStorage', { value: host.jsdom.window.sessionStorage, configurable: true, writable: true })
}
