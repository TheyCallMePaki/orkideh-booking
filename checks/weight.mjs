#!/usr/bin/env node
/**
 * IDEA 5 — page weight budget
 *
 * Run AFTER `next build`:  node checks/weight.mjs
 * Exits non-zero if any route blows the budget, so it can gate a build.
 *
 * Why: Iranian mobile data is paid for by the megabyte. That is the same
 * reasoning that gave RelStatus a «بیشتر ببین» button instead of infinite
 * scroll — but nothing enforced it, so it stayed a good intention.
 *
 * BUDGETS — tuned for a mobile-first Iranian site on a slow connection.
 * Raise them deliberately, with a reason, not because a build went red.
 *
 * What is measured, and how: every route in
 * `.next/app-path-routes-manifest.json` (filtered to entries ending in
 * "/page", so route-handler files like "/favicon.ico/route" are excluded)
 * is measured by collecting every `<script src="/_next/static/...">` its
 * rendered HTML references — that IS the set of JS a fresh visit to that
 * route has to load — then summing gzipped sizes of those files straight off
 * disk under `.next/static/...` (the same files the server serves).
 *
 * A statically-built route has its HTML sitting at `.next/server/app/`; that
 * file is read directly. A `force-dynamic` route (`/nobat`, `/nobat/[slug]`,
 * `/khadamat/[slug]` as of Task 15 — all under the (site) route group since
 * phase 2b; the manifest still keys them by URL, so nothing here reads the
 * group name) has no prerendered HTML — the only way to see what it actually
 * ships is to ask a running server for it:
 *
 *   - WEIGHT_BASE — base URL of a running production server to fetch
 *     dynamic routes from. Default: http://localhost:3000. Start one with
 *     `npm run start` (or `ADMIN_AUTH_READY=1 npm run start` for the open
 *     build) before running this check if any route is dynamic.
 *   - WEIGHT_SLUG — concrete value substituted for every `[param]` segment
 *     in a dynamic route's path (e.g. `/nobat/[slug]` → `/nobat/moshavere`).
 *     No default. If a dynamic-segment route exists in this build and
 *     WEIGHT_SLUG is unset, that route is a hard failure naming the env var
 *     to set, not a skip.
 *   - WEIGHT_ADMIN_TOKEN — an admin session (checks/smoke-session.ts, minted
 *     with the server's AUTH_SECRET), sent as the cookie on every /admin/*
 *     route. In an open build (the default since phase 4b) those pages are
 *     the 404 without one, so an unset token there is a hard failure too.
 *
 * A fetched route must answer 200 — a 404 page would measure the not-found
 * chunks and silently report a small, wrong number, and a redirect (3xx)
 * would measure whatever page is at the OTHER end of it. Redirects are
 * fetched with `redirect: 'manual'` so they surface as their real 3xx status
 * instead of being silently followed. A non-200 response (redirect
 * included) or a failed/timed-out connection (15s cap via
 * `AbortSignal.timeout`) is a hard failure naming the route and
 * WEIGHT_BASE, not a skip. There is no "skipping" path left in this script:
 * every page route is either measured or the run fails non-zero. Routes
 * fetched from a live server are marked "(fetched)" in the report.
 *
 * A route's HTML can reference a chunk that isn't actually on disk under
 * `.next/static/...` — e.g. a running server left over from a different
 * build than the one this check is reading from disk. That is also a hard
 * failure naming the missing chunk and the route, not a silent
 * under-count: measuring 3 of a route's 4 chunks and reporting the smaller
 * total as "within budget" would be worse than not measuring it at all.
 *
 * Per-route JS discovery via HTML script tags (rather than
 * `.next/app-build-manifest.json`) is a Turbopack (Next.js 16 default
 * builder) accommodation — Turbopack does not emit that manifest file.
 */
const BUDGET = {
  routeJsGzipKB: 220,   // first-load JS per route, gzipped. Next's own baseline is ~90. Raised from 180 after the 2b design pass (Estedad + shell = 187KB), Iliya 2026-09-23.
  singleImageKB: 200,   // any one image file
  totalImagesKB: 900,   // all images in /public together
}

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, extname } from 'node:path'
import { gzipSync } from 'node:zlib'

const root = process.cwd()
const fail = []
const note = []

// ---------- 1. first-load JS per route ----------
const routesManifestPath = join(root, '.next', 'app-path-routes-manifest.json')
if (!existsSync(routesManifestPath)) {
  console.error('No .next/app-path-routes-manifest.json — run `next build` first.')
  process.exit(2)
}
const routesManifest = JSON.parse(readFileSync(routesManifestPath, 'utf8'))

// Only actual pages (keys ending "/page"), not route handlers such as
// "/favicon.ico/route".
const routes = Object.entries(routesManifest)
  .filter(([key]) => key.endsWith('/page'))
  .map(([, urlPath]) => urlPath)

// A manifest with no page routes measures nothing, and "nothing over budget"
// is not the same as "within budget". Fail, don't report an empty pass.
if (routes.length === 0) {
  console.error('No page routes in .next/app-path-routes-manifest.json — nothing to measure. Is this a real build?')
  process.exit(1)
}

function scriptBytesFromHtml(route, html) {
  const scriptSrcs = new Set(
    [...html.matchAll(/<script[^>]+src="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1])
  )
  let bytes = 0
  let ok = true
  for (const src of scriptSrcs) {
    if (!src.endsWith('.js')) continue
    const p = join(root, '.next', src.replace(/^\/_next\//, ''))
    if (existsSync(p)) {
      bytes += gzipSync(readFileSync(p)).length
    } else {
      fail.push(
        `${route} — references chunk ${src}, which is missing from ` +
        `.next/static on disk — the running server is not serving this build.`
      )
      ok = false
    }
  }
  return { bytes, ok }
}

for (const route of routes) {
  const htmlRelPath = route === '/' ? 'index.html' : `${route.replace(/^\//, '')}.html`
  const htmlPath = join(root, '.next', 'server', 'app', htmlRelPath)

  let html
  let fetched = false

  if (existsSync(htmlPath)) {
    html = readFileSync(htmlPath, 'utf8')
  } else {
    // Dynamic route (e.g. force-dynamic) — no prerendered HTML. Fetch it
    // from a running production server instead of skipping it.
    const hasParam = /\[[^\]]+\]/.test(route)
    if (hasParam && !process.env.WEIGHT_SLUG) {
      fail.push(
        `${route} — dynamic-segment route has no built HTML and WEIGHT_SLUG ` +
        `is unset. Set WEIGHT_SLUG=<a-real-slug> (e.g. WEIGHT_SLUG=moshavere) ` +
        `to measure it against a running server.`
      )
      continue
    }
    // An open build's inner admin pages are the 404 without a session (phase 4b), so they are
    // measured logged in; the login at /admin itself needs none.
    const needsSession = route.startsWith('/admin/')
    if (needsSession && !process.env.WEIGHT_ADMIN_TOKEN) {
      fail.push(
        `${route} — an admin page answers 404 without a session and WEIGHT_ADMIN_TOKEN is ` +
        `unset. Mint one with checks/smoke-session.ts (the server's AUTH_SECRET) to measure it.`
      )
      continue
    }
    const urlPath = hasParam
      ? route.replace(/\[[^\]]+\]/g, encodeURIComponent(process.env.WEIGHT_SLUG))
      : route
    const base = (process.env.WEIGHT_BASE || 'http://localhost:3000').replace(/\/+$/, '')
    const url = `${base}${urlPath}`
    try {
      const headers = needsSession ? { cookie: `__Host-orkideh-admin=${process.env.WEIGHT_ADMIN_TOKEN}` } : {}
      const res = await fetch(url, { redirect: 'manual', headers, signal: AbortSignal.timeout(15_000) })
      if (res.status !== 200) {
        fail.push(
          `${route} — fetch ${url} returned ${res.status} (need 200; a ` +
          `non-200 response — including a redirect — measures the wrong ` +
          `page's chunks and would lie about weight).`
        )
        continue
      }
      html = await res.text()
      fetched = true
    } catch (err) {
      fail.push(
        `${route} — could not reach ${url} (${err.message}). Is a ` +
        `production server running? Start one (\`npm run start\`) or point ` +
        `WEIGHT_BASE at one that is.`
      )
      continue
    }
  }

  const { bytes, ok } = scriptBytesFromHtml(route, html)
  if (!ok) continue // already recorded as a fail above; don't also report an under-counted KB figure
  const kb = Math.round(bytes / 1024)
  const label = `${route} — ${kb}KB${fetched ? ' (fetched)' : ''}`
  if (kb > BUDGET.routeJsGzipKB) fail.push(`${label} (budget ${BUDGET.routeJsGzipKB}KB)`)
  else note.push(label)
}

// ---------- 2. images ----------
const IMG = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif', '.svg'])
function walk(d) {
  let out = []
  if (!existsSync(d)) return out
  for (const e of readdirSync(d)) {
    const p = join(d, e)
    if (statSync(p).isDirectory()) out = out.concat(walk(p))
    else out.push(p)
  }
  return out
}
let imgTotal = 0
for (const f of walk(join(root, 'public'))) {
  if (!IMG.has(extname(f).toLowerCase())) continue
  const kb = Math.round(statSync(f).size / 1024)
  imgTotal += kb
  if (kb > BUDGET.singleImageKB) {
    fail.push(`${f.replace(root + '/', '')} — ${kb}KB image (budget ${BUDGET.singleImageKB}KB)`)
  }
}
if (imgTotal > BUDGET.totalImagesKB) {
  fail.push(`all images together — ${imgTotal}KB (budget ${BUDGET.totalImagesKB}KB)`)
}

// ---------- report ----------
if (note.length) {
  console.log('Routes within budget:')
  for (const n of note.sort()) console.log('  ' + n)
}
console.log(`Images: ${imgTotal}KB total`)

if (fail.length) {
  console.error('\nOVER BUDGET OR UNMEASURED:')
  for (const f of fail) console.error('  ✗ ' + f)
  console.error('\nEvery extra KB is money out of an Iranian phone plan, and an')
  console.error('unmeasured route is a budget nobody actually checked. Fix it,')
  console.error('measure it, or raise the budget in checks/weight.mjs on purpose.')
  process.exit(1)
}
console.log('\nAll within budget.')
