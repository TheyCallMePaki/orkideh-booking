import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import ts from 'typescript'
import { walk } from '@/__tests__/sweep'

/**
 * Spec 4b §4.1: requireAdmin() is the first statement of every admin page and of every exported
 * admin server action, never only the layout (a layout does not re-run on navigation and does
 * not stop the page under it from rendering). Read from the syntax tree, so a comment or a string
 * cannot satisfy it. The root page branches on getAdmin() instead; the login form's two actions
 * are the only ones that answer without a session.
 */
const ADMIN = join(process.cwd(), 'src', 'app', 'admin')
const FILES = walk(ADMIN).filter((f) => !f.split(sep).includes('__tests__'))
const ROOT_PAGE = join(ADMIN, 'page.admin.tsx')
const LOGIN_ACTIONS = join(ADMIN, 'login', 'actions.ts')
const SESSIONLESS = ['requestAdminCodeAction', 'verifyAdminCodeAction']
const REQUIRE = /^(const \w+ = )?await requireAdmin\(\);?$/
/** Next's segment and metadata conventions under the gate; only the root's three are read as checked. */
const SEGMENT_FILE =
  /^(layout|template|loading|default|error|global-error|not-found|forbidden|unauthorized|route|opengraph-image|twitter-image|icon|apple-icon|sitemap|robots|manifest)\d*\.admin\.tsx$/
const ROOT_SEGMENT_FILES = ['layout.admin.tsx', 'error.admin.tsx', 'not-found.admin.tsx'].map((f) => join(ADMIN, f))

/**
 * By the file's own extension: a .ts file read as TSX takes `<T>(x: T) => x` for a JSX tag and
 * silently drops the rest of the file, an unchecked action included (fix-wave review F4).
 */
const kind = (file: string) => (file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
const parse = (file: string) =>
  ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, kind(file))
/** Syntax errors only, as the compiler reports them; a file this sweep cannot read fails it. */
const syntaxErrors = (file: string) =>
  (ts.transpileModule(readFileSync(file, 'utf8'), {
    fileName: file, reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.Preserve },
  }).diagnostics ?? []).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))
const has = (n: ts.Node, kind: ts.SyntaxKind) =>
  ts.canHaveModifiers(n) && (ts.getModifiers(n) ?? []).some((m) => m.kind === kind)
const exportedFunctions = (sf: ts.SourceFile) =>
  sf.statements.filter((s): s is ts.FunctionDeclaration => ts.isFunctionDeclaration(s) && has(s, ts.SyntaxKind.ExportKeyword))
const firstStatement = (fn: ts.FunctionDeclaration) => fn.body?.statements[0]?.getText() ?? ''

describe('every admin page checks the session first', () => {
  const pages = FILES.filter((f) => f.endsWith(`${sep}page.admin.tsx`))
  it('finds the pages', () => { expect(pages.length).toBeGreaterThanOrEqual(6) })
  for (const page of pages) {
    it(relative(ADMIN, page), () => {
      const fn = exportedFunctions(parse(page)).find((f) => has(f, ts.SyntaxKind.DefaultKeyword))
      expect(fn, 'a default-exported async function declaration').toBeDefined()
      if (page === ROOT_PAGE) expect(firstStatement(fn!)).toMatch(/await getAdmin\(\)/)
      else expect(firstStatement(fn!)).toMatch(REQUIRE)
    })
  }
})

describe('every exported admin action checks the session first', () => {
  const files = FILES.filter((f) => f.endsWith(`${sep}actions.ts`))
  it('finds the action files', () => { expect(files.length).toBeGreaterThanOrEqual(7) })
  for (const file of files) {
    const rel = relative(ADMIN, file)
    it(rel, () => {
      const sf = parse(file)
      const other = sf.statements.filter((s) =>
        (ts.isVariableStatement(s) && has(s, ts.SyntaxKind.ExportKeyword)) || ts.isExportDeclaration(s) || ts.isExportAssignment(s))
      expect(other.map((s) => s.getText()), 'admin actions are exported function declarations only').toEqual([])
      const fns = exportedFunctions(sf)
      expect(fns.length).toBeGreaterThan(0)
      for (const fn of fns) {
        const name = fn.name?.text ?? '(anonymous)'
        if (file === LOGIN_ACTIONS && SESSIONLESS.includes(name)) continue
        expect(firstStatement(fn), `${rel}: ${name}`).toMatch(REQUIRE)
      }
    })
  }
  it('lets exactly the login form\'s two actions answer without a session', () => {
    expect(exportedFunctions(parse(LOGIN_ACTIONS)).map((fn) => fn.name?.text).sort()).toEqual([...SESSIONLESS].sort())
  })
})

/** The 'use server' directives in a statement list's prologue (a comment or a later string is not one). */
const serverDirectives = (statements: ts.NodeArray<ts.Statement>) => {
  const found: ts.Statement[] = []
  for (const s of statements) {
    if (!ts.isExpressionStatement(s) || !ts.isStringLiteral(s.expression)) break
    if (s.expression.text === 'use server') found.push(s)
  }
  return found
}

/**
 * 4b review M4: the sweeps above choose files by name, so an action anywhere else would pass them
 * all. These hold the names to the directive: a file-level 'use server' only in an `actions.ts`,
 * none inside a function, no route handler, and generateMetadata checks the session too.
 */
describe('nothing under src/app/admin answers outside the sweeps above', () => {
  const code = FILES.filter((f) => /\.(ts|tsx)$/.test(f))
  it('finds the files', () => { expect(code.length).toBeGreaterThanOrEqual(20) })
  for (const file of code) {
    const rel = relative(ADMIN, file)
    it(rel, () => {
      expect(syntaxErrors(file), `${rel}: parses cleanly, or this sweep reads only part of it`).toEqual([])
      const sf = parse(file)
      const isActions = file.endsWith(`${sep}actions.ts`)
      expect(serverDirectives(sf.statements).length > 0, `${rel}: a file-level 'use server' exactly in actions.ts`).toBe(isActions)
      const inline: string[] = []
      const visit = (n: ts.Node) => {
        if (ts.isFunctionLike(n) && 'body' in n && n.body && ts.isBlock(n.body as ts.Node) && serverDirectives((n.body as ts.Block).statements).length > 0) {
          inline.push(n.getText().slice(0, 60))
        }
        ts.forEachChild(n, visit)
      }
      visit(sf)
      expect(inline, `${rel}: an inline 'use server' is an action no sweep reads`).toEqual([])
      // Fix-wave review F3: a route handler or a metadata image answers with no page's check before
      // it, and a nested layout's output lands in the flight above the page's 404. Only the files
      // these sweeps read are allowed; a new kind needs its own check first.
      if (SEGMENT_FILE.test(file.split(sep).pop() ?? '')) {
        expect(ROOT_SEGMENT_FILES, `${rel}: a route handler, metadata route or nested segment file no sweep reads`).toContain(file)
      }
      const metaVar = sf.statements.some((s) => ts.isVariableStatement(s) && has(s, ts.SyntaxKind.ExportKeyword) &&
        s.declarationList.declarations.some((d) => d.name.getText() === 'generateMetadata'))
      expect(metaVar, `${rel}: generateMetadata as a function declaration, so this sweep can read it`).toBe(false)
      // Fix-wave review F2: `export { generateMetadata }` or `export * from` would carry it past the
      // declaration check below.
      const reexports = sf.statements.filter((s) => ts.isExportDeclaration(s) && (!s.exportClause ||
        (ts.isNamedExports(s.exportClause) && s.exportClause.elements.some((e) => e.name.text === 'generateMetadata'))))
      expect(reexports.map((s) => s.getText()), `${rel}: no export * and no re-exported generateMetadata`).toEqual([])
      const meta = exportedFunctions(sf).find((f) => f.name?.text === 'generateMetadata')
      if (meta) expect(firstStatement(meta), `${rel}: generateMetadata`).toMatch(REQUIRE)
    })
  }
})
