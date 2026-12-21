import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

/** Every file under `dir`, recursively. Callers filter by extension and drop `__tests__`. */
export function walk(dir: string): string[] {
  let out: string[] = []
  for (const e of readdirSync(dir)) {
    const p = join(dir, e)
    if (statSync(p).isDirectory()) out = out.concat(walk(p))
    else out.push(p)
  }
  return out
}

/**
 * Drops block and line comments — a docblock may quote a banned character or
 * phrase to explain the rule. Block comments keep their newlines so the
 * reported line numbers stay those of the real file.
 */
export function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ''))
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1')
}
