/** The page's own reload, in a module of its own so a test can stand in for it: jsdom's location cannot be stubbed. */
export function reloadPage() {
  window.location.reload()
}
