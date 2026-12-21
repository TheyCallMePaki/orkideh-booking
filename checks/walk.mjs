// The booking walk, scripted: drives the dev server through every state of the public flow over
// Chrome's DevTools protocol, checks each screen, and shoots it. Built for phase 2b's T9; rerun it
// after any visual change to the (site) pages, then open the pictures next to .tmp/shots/comps/.
//
// usage: node checks/walk.mjs <out-dir> [otp-file] [--admin]
//   --admin walks the panel's login instead of the booking (phase 4b), as the seeded test staff number.
//   With the dev server on :3000 (preview_start orkideh-dev) and the dev DB on :5433.
//   When the script prints WAITING_FOR_OTP, read the code from the dev server's `[notify] otp` log
//   line and write it into <otp-file>. Without an otp-file the booking is not walked, and that is a
//   FAIL: every skip is a failure (CONTEXT §Engineering rulings).
//   env: WALK_DAY    a day button's label with free times, in the week the strip opens on (the week
//                    of the first free day, so usually this week)  (default «9 مهر», stale after that day)
//        WALK_TIME   the time to book; a booked time is gone after (default 09:30)
//        WALK_TIME_B a second free time, for the cooldown/cancel pass (default 10:30)
//        WALK_ERROR  a throwaway route under (site)/ that throws, to shoot the error page (a FAIL when unset)
//
// Per screen: no horizontal scroll, no Persian/Arabic-Indic digits, one header and one footer after
// hydration (the error page has no footer by design). Shots are DPR 2: <name>.png full page at 375,
// <name>-320.png at 320, and viewport shots mobile.png / desktop*.png for Impeccable's finish review.
// Why CDP metrics and not a narrow window: headless Chrome crops the right of an RTL page shot through
// --window-size (CONTEXT §Persian, RTL and CSS). Why each route starts from cleared storage: the draft
// restorer sends /nobat back to a half-done booking. Why focus emulation: a headless page is never
// focused, so focus styles never show (LESSONS, 2026-09-30). Why every button is pressed with CDP
// mouse events and never a scripted .click(): a real tap runs React's commit in the microtask
// checkpoint between the click listeners and the default action, so a button React re-renders
// mid-click acts as what it has become; a scripted click runs the default action first and hides it.
// «ادامه» turned into the step-3 submit that way and passed every test and this walk (whole-branch
// review C1). Every result prints; exit 1 on a failure.
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const BASE = 'http://localhost:3000'
const [OUT, OTP_FILE] = process.argv.slice(2).filter((a) => !a.startsWith('--')) // --admin without an otp-file is a skip, not a file named --admin
if (!OUT) { console.error('usage: node checks/walk.mjs <out-dir> [otp-file] [--admin]'); process.exit(2) }
const DAY = process.env.WALK_DAY || '9 مهر'
const TIME = process.env.WALK_TIME || '09:30'
const TIME_B = process.env.WALK_TIME_B || '10:30'
const ERROR_ROUTE = process.env.WALK_ERROR
mkdirSync(OUT, { recursive: true })
if (OTP_FILE && existsSync(OTP_FILE)) rmSync(OTP_FILE)

// Port 0: Chrome picks a free port and writes it into the profile's DevToolsActivePort. A fixed port
// (9334 until 2026-10-09) let this script attach to another session's headless Chrome on the same
// port, walk that browser's page and die when it closed (exit 13).
const profile = mkdtempSync(join(tmpdir(), 'walk-'))
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--window-size=1440,1000', '--hide-scrollbars', 'about:blank',
], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let port, target
for (let i = 0; i < 150 && !target; i++) { // 30s: a loaded machine has taken longer than 10s to start Chrome
  await sleep(200)
  try {
    port ??= readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]
    target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page')
  } catch {}
}
if (!target) { console.error('WALK: Chrome did not start within 30s'); chrome.kill(); process.exit(1) }
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let seq = 0
const pending = new Map()
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
})
const send = (method, params = {}) => new Promise((res, rej) => {
  const id = ++seq
  pending.set(id, (m) => (m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result)))
  ws.send(JSON.stringify({ id, method, params }))
})
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
  return r.result.value
}

let W = 375
const H = 812
const metrics = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: width < 768 })
const results = []
const fail = (msg) => { results.push('FAIL ' + msg); console.log('FAIL', msg) }
let finishing = false
const finish = () => {
  finishing = true
  console.log('\n==== summary ====')
  for (const r of results) console.log(r)
  const bad = results.some((r) => r.startsWith('FAIL'))
  console.log(bad ? 'WALK: FAILURES' : 'WALK: CLEAN')
  ws.close(); chrome.kill(); process.exit(bad ? 1 : 0)
}
process.on('unhandledRejection', (e) => { fail(`crashed: ${e.message}`); finish() })
// A browser that goes away leaves every await pending and node exits 13 with no summary.
ws.addEventListener('close', () => { if (!finishing) { fail('the browser went away mid-walk'); finish() } })

await send('Page.enable')
await send('Emulation.setFocusEmulationEnabled', { enabled: true })
// Counts what a tap set off: the browser's own validation, and any form submitted.
await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__walk = { invalid: 0, submit: 0 };
  addEventListener('invalid', () => window.__walk.invalid++, true);
  addEventListener('submit', () => window.__walk.submit++, true)` })
await metrics(W, H)

async function waitFor(expr, label, ms = 15000) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    try { if (await ev(expr)) return true } catch {}
    await sleep(150)
  }
  fail(`timeout waiting for ${label}`)
  return false
}
async function load(url) {
  await send('Page.navigate', { url })
  await sleep(400)
  await waitFor('document.readyState === "complete"', 'load ' + url)
}
async function go(path) {
  await load(BASE + '/icon.svg') // same origin, so the storage below is the page's
  await ev('try { sessionStorage.clear(); localStorage.clear() } catch {}')
  await load(BASE + path)
  await ev('document.fonts.ready.then(() => 1)')
  await sleep(1200) // hydration: a doubled header once showed only after it
}
const byText = (text, sel = 'button, a') => `[...document.querySelectorAll(${JSON.stringify(sel)})].find(e => (e.getAttribute('aria-label') || e.innerText || '').trim() === ${JSON.stringify(text)})`
/**
 * A real tap on the button or link reading `text`: scrolled to the middle, hit-tested (a tap that
 * would land on something drawn over it fails), then CDP mouse pressed/released at its centre.
 * Afterwards no validation bubble may have shown, and a form was submitted only when `submits`.
 */
async function tap(text, { submits = false, sel } = {}) {
  if (!(await waitFor(`!!${byText(text, sel)}`, `«${text}»`))) return
  const at = await ev(`(() => { const e = ${byText(text, sel)}; e.scrollIntoView({ block: 'center' })
    const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2
    const hit = document.elementFromPoint(x, y)
    window.__walk.invalid = 0; window.__walk.submit = 0
    return { x, y, covered: !hit || !(e === hit || e.contains(hit)) } })()`)
  if (at.covered) { fail(`«${text}» @${W} is covered where a tap would land`); return }
  for (const type of ['mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 })
  }
  await sleep(400)
  const seen = await ev('window.__walk')
  if (seen.invalid) fail(`«${text}» @${W} raised the browser's own validation bubble`)
  if (submits && !seen.submit) fail(`«${text}» @${W} submitted nothing`)
  if (!submits && seen.submit) fail(`«${text}» @${W} submitted a form it should not have`)
}
async function fill(selector, value) {
  await waitFor(`!!document.querySelector(${JSON.stringify(selector)})`, selector)
  await ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await sleep(200)
}
const CODE = 'input[data-walk=code]'
const markCode = () => ev(`(() => { const i = [...document.querySelectorAll('input')].find(i => [...(i.labels || [])].some(l => l.innerText.trim() === 'کد پیامکی')); if (i) i.setAttribute('data-walk', 'code'); return !!i })()`)
const alertText = () => ev(`document.querySelector('[role=alert]')?.innerText`)

async function check(name, { footer = 1 } = {}) {
  const c = await ev(`(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    persianDigits: /[۰-۹٠-٩]/.test(document.body.innerText),
    headers: document.querySelectorAll('header').length,
    footers: document.querySelectorAll('footer').length,
  }))()`)
  const line = `${name} @${W}: overflow ${c.overflow}, wrong-script digits ${c.persianDigits}, header ${c.headers}, footer ${c.footers}`
  console.log(line); results.push(line)
  if (c.overflow !== 0) fail(`${name} @${W} scrolls sideways by ${c.overflow}px`)
  if (c.persianDigits) fail(`${name} @${W} shows Persian/Arabic-Indic digits`)
  if (c.headers !== 1) fail(`${name} @${W} has ${c.headers} headers`)
  if (c.footers !== footer) fail(`${name} @${W} has ${c.footers} footers, expected ${footer}`)
}
async function shot(name) {
  await ev(`document.querySelectorAll('nextjs-portal').forEach(n => n.remove())`) // the dev overlay
  const height = await ev('Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)')
  await metrics(W, Math.max(H, height)) // full height, so the sticky bar sits in flow at the end
  await sleep(400)
  const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: W, height: Math.max(H, height), scale: 1 } })
  const out = join(OUT, `${name}${W === 375 ? '' : '-' + W}.png`)
  writeFileSync(out, Buffer.from(s.data, 'base64'))
  await metrics(W, H); await sleep(200)
  console.log('shot', out)
}
// «ورودها» (comps g1b, g2): every table's last column sits on the table's left edge. Two text-align
// utilities on one cell leave it to the stylesheet's order which wins, and in T8 text-right won.
async function lastColumnOnEdge(name) {
  const off = await ev(`[...document.querySelectorAll('main table')].flatMap((t) => {
    const left = t.getBoundingClientRect().left
    return [...t.querySelectorAll('tr > :last-child')].filter((c) => c.colSpan === 1 && c.textContent.trim())
      .map((c) => { const r = document.createRange(); r.selectNodeContents(c); return Math.round(r.getBoundingClientRect().left - left) })
  }).filter((d) => d > 1)`)
  if (off.length) fail(`${name} @${W}: ${off.length} last-column cells sit off the table's left edge (by ${[...new Set(off)].join(', ')}px)`)
}
async function view(name, width, height) {
  await metrics(width, height); await sleep(500)
  await ev(`document.querySelectorAll('nextjs-portal').forEach(n => n.remove())`)
  const s = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } })
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(s.data, 'base64'))
  console.log('view', join(OUT, `${name}.png`))
}
// The phone field: +98 drawn at the left, the typed digits grouped after it, never under it or clipped.
async function phoneFit(expected) {
  const r = await ev(`(() => { const i = document.querySelector('input[type=tel]'); const p = i.parentElement.querySelector('span[aria-hidden]')
    const cs = getComputedStyle(i)
    return { value: i.value, prefix: p?.innerText, gap: Math.round(i.getBoundingClientRect().left + parseFloat(cs.paddingLeft) - (p?.getBoundingClientRect().right ?? 0)),
      clipped: i.scrollWidth > i.clientWidth, align: cs.textAlign } })()`)
  results.push(`phone @${W}: ${JSON.stringify(r)}`)
  if (r.value !== expected) fail(`phone @${W} reads «${r.value}», expected «${expected}»`)
  if (r.prefix !== '+98') fail(`phone @${W} has no +98 before it`)
  if (r.gap < 4) fail(`phone @${W}: the digits start ${r.gap}px after the +98`)
  if (r.clipped) fail(`phone @${W}: the number is clipped`)
}
// The week strip: full names at 375, initials under 360 where the full ones touch.
async function dayNames(want) {
  const r = await ev(`(() => { const vis = (sel) => [...document.querySelectorAll(sel)].filter(e => getComputedStyle(e).display !== 'none')
    const labels = [...document.querySelectorAll('[role=grid] button small')].map(e => e.getBoundingClientRect()).sort((a, b) => a.left - b.left)
    const gaps = labels.slice(1).map((b, k) => b.left - labels[k].right)
    return { full: vis('[class~="max-[359px]:hidden"]').length, initial: vis('[class~="max-[359px]:inline"]').length, minGap: Math.round(Math.min(...gaps)) } })()`)
  results.push(`week names @${W}: ${JSON.stringify(r)}`)
  const ok = want === 'full' ? r.full > 0 && r.initial === 0 : r.initial > 0 && r.full === 0
  if (!ok) fail(`week names @${W} are not ${want}`)
  if (r.minGap < 8) fail(`week names @${W} are ${r.minGap}px apart`)
}
const SENT_LABEL = `[...document.querySelectorAll('label')].some(l => l.innerText.trim() === 'کد پیامکی')`
async function toStep2(time) {
  await go('/nobat/moshavere'); await tap(DAY); await tap(time)
  await waitFor(`!!${byText('ادامه')}`, '«ادامه» on the bar')
}
/** «ادامه» lands on the phone field, empty and focused: nothing sent, no bubble (tap checks those). */
async function proceed() {
  await tap('ادامه')
  if (!(await waitFor(`!!document.querySelector('input[type=tel]')`, 'the phone input'))) return
  const r = await ev(`({ code: ${SENT_LABEL}, focused: document.activeElement === document.querySelector('input[type=tel]') })`)
  if (r.code) fail(`«ادامه» @${W} sent a code`)
  if (!r.focused) fail(`«ادامه» @${W} left focus off the phone field`)
}
async function toStep3(time) {
  await toStep2(time); await proceed()
}
/**
 * After a refusal, focus is on the field it is about. A tap focuses the pill, the pill is disabled
 * while the request runs, and Chrome then drops focus to <body> (the focus fixup rule); jsdom never
 * does, so only this walk sees it.
 */
async function focusedOn(selector, what) {
  await waitFor(`document.activeElement === document.querySelector(${JSON.stringify(selector)})`, `focus on ${what} @${W}`)
}

// ---- the admin login (phase 4b): node checks/walk.mjs <out-dir> <otp-file> --admin ----
// Every refusal first, then a real login as the seeded test staff number (scripts/seed-dev.ts,
// made up), the panel, «خروج», and the 404 a logged-out panel page must be. The OTP hand-off is
// the booking walk's: read the `[notify] otp -> +989120000001` line and write the code to the file.
if (process.argv.includes('--admin')) {
  const STAFF = '09120000001'
  const ALERT = `!!document.querySelector('[role=alert]')`
  const LOGIN_PAGE = { footer: 0 }
  const PANEL = { footer: 0 }
  await go('/admin'); await check('admin login', LOGIN_PAGE); await shot('20-admin-login')
  await tap('ارسال کد', { submits: true })
  await waitFor(ALERT, 'the empty-number line')
  results.push('admin empty number: ' + await alertText()); await focusedOn('#admin-phone', 'the number after the empty-number line')
  await fill('#admin-phone', '09129999999') // made up, not on the list
  await tap('ارسال کد', { submits: true })
  await waitFor(`!!document.querySelector('#admin-code')`, 'the code step for a number not on the list')
  await check('admin code', LOGIN_PAGE); await shot('21-admin-code')
  await fill('#admin-code', '000000'); await tap('ورود', { submits: true })
  await waitFor(ALERT, 'the failed-code line')
  results.push('admin failed code: ' + await alertText()); await focusedOn('#admin-code', 'the code after the failed-code line')
  await check('admin code refused', LOGIN_PAGE); await shot('21-admin-code-refused')
  await tap('درخواست کد جدید'); await focusedOn('#admin-phone', 'the number after «درخواست کد جدید»')
  await fill('#admin-phone', STAFF); await tap('ارسال کد', { submits: true })
  await waitFor(`!!document.querySelector('#admin-code')`, 'the code step for the staff number')
  if (!OTP_FILE) fail('skipped: the admin login (no otp-file)')
  else {
    console.log('WAITING_FOR_OTP ' + STAFF)
    let code
    for (let i = 0; i < 600 && !code; i++) { await sleep(500); if (existsSync(OTP_FILE)) code = readFileSync(OTP_FILE, 'utf8').trim() }
    if (!code) fail('no OTP handed over')
    else {
      await fill('#admin-code', code); await tap('ورود', { submits: true })
      if (await waitFor(`location.pathname === '/admin/services'`, 'the panel after «ورود»')) {
        await check('admin services', PANEL); await shot('22-admin-services')
        await go('/admin/logins')
        if (!(await ev(`document.body.innerText.includes('اکنون در پنل') && document.body.innerText.includes('منشی آزمایشی')`))) fail('«ورودها» does not show the open session')
        // The third section's heading shows whether or not the code-request log has rows yet.
        if (!(await ev(`document.body.innerText.includes('درخواست کد از مرورگرهای ناشناس')`))) fail('«ورودها» has no code-request section')
        await check('admin logins', PANEL); await lastColumnOnEdge('admin logins'); await shot('23-admin-logins')
        await go('/admin/errors'); await check('admin errors', PANEL); await shot('24-admin-errors')
        W = 320; await metrics(W, H)
        await go('/admin/logins'); await check('admin logins', PANEL); await lastColumnOnEdge('admin logins'); await shot('23-admin-logins')
        await go('/admin/errors'); await check('admin errors', PANEL); await shot('24-admin-errors')
        W = 1440; await metrics(W, 900)
        await go('/admin/logins'); await check('admin logins', PANEL); await lastColumnOnEdge('admin logins'); await view('desktop-admin-logins', 1440, 900)
        await go('/admin/errors'); await check('admin errors', PANEL); await view('desktop-admin-errors', 1440, 900)
        W = 375; await metrics(W, H); await go('/admin/services')
        await tap('خروج', { submits: true })
        await waitFor(`location.pathname === '/admin' && !!document.querySelector('#admin-phone')`, 'the login after «خروج»')
        await go('/admin/services')
        if (!(await ev(`document.body.innerText.includes('یافت نشد')`))) fail('/admin/services after «خروج» is not the 404 page')
        await shot('25-admin-after-logout')
      }
    }
  }
  W = 320; await metrics(W, H); await go('/admin'); await check('admin login', LOGIN_PAGE); await shot('20-admin-login')
  W = 1440; await metrics(W, 900); await go('/admin'); await check('admin login', LOGIN_PAGE); await view('desktop-admin-login', 1440, 900)
  finish()
}

// ---- 375 ----
await go('/nobat'); await check('step 1'); await shot('01-nobat')
await go('/nobat/moshavere'); await check('step 2 on arrival'); await shot('02-step2-arrival')
await toStep2(TIME); await check('step 2, time picked'); await dayNames('full'); await shot('02-step2-picked'); await view('mobile', 375, H)
await tap('نمایش کل ماه'); await check('step 2, month'); await shot('02-step2-month')
await tap('نمایش یک هفته'); await waitFor(`!!${byText('نمایش کل ماه')}`, 'the week strip back')
await proceed()
await check('step 3, phone'); await shot('03-phone')

await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] })
await sleep(300)
const dark = await ev(`(() => { const i = document.querySelector('input[type=tel]');
  return { dark: matchMedia('(prefers-color-scheme: dark)').matches, root: getComputedStyle(document.documentElement).colorScheme, input: getComputedStyle(i).colorScheme } })()`)
results.push('dark emulated on step 3: ' + JSON.stringify(dark))
if (!dark.dark || !/light/.test(dark.root) || !/light/.test(dark.input)) fail('step 3 does not stay light under a dark phone')
await shot('03-phone-dark')
await send('Emulation.setEmulatedMedia', { features: [] })

await fill('input[type=tel]', '09123456789'); await check('step 3, phone typed'); await phoneFit('912 345 6789'); await shot('03-phone-filled')
await fill('input[type=tel]', '09120000009')
await tap('ارسال کد', { submits: true })
await waitFor(SENT_LABEL, 'the code input')
await markCode(); await check('step 3, code'); await shot('04-code')
await fill(CODE, '000000'); await tap('تأیید و ثبت نوبت', { submits: true })
await waitFor(`!!document.querySelector('[role=alert]')`, 'the wrong-code alert')
results.push('wrong code: ' + await alertText()); await focusedOn(CODE, 'the code after the wrong-code line'); await check('step 3, wrong code'); await shot('04-wrong-code')

if (!OTP_FILE) fail('skipped: the booking and the confirmation (no otp-file)')
else {
  console.log('WAITING_FOR_OTP 09120000009')
  let code
  for (let i = 0; i < 600 && !code; i++) { await sleep(500); if (existsSync(OTP_FILE)) code = readFileSync(OTP_FILE, 'utf8').trim() }
  if (!code) fail('no OTP handed over')
  else {
    await fill(CODE, code); await tap('تأیید و ثبت نوبت', { submits: true })
    if (await waitFor(`document.body.innerText.includes('نوبت شما ثبت شد')`, 'the confirmation')) { await check('confirmation'); await shot('05-confirmation') }
  }
}

// On a second phone that never books: an empty field refused in Persian, back to «زمان» and «ادامه»
// again with the phone typed (C1 sent the code here), an empty code, the cooldown line, «انصراف».
await toStep3(TIME_B)
await tap('ارسال کد', { submits: true })
await waitFor(`!!document.querySelector('[role=alert]')`, 'the empty-phone line')
results.push('empty phone: ' + await alertText()); await focusedOn('input[type=tel]', 'the phone field after the empty-phone line')
await fill('input[type=tel]', '09120000008')
await tap('زمان'); await waitFor(`!!${byText('ادامه')}`, '«ادامه» after stepping back')
const backFocus = await ev(`document.activeElement?.getAttribute('aria-pressed') === 'true' && document.activeElement.innerText.trim()`)
if (backFocus !== TIME_B) fail(`back to «زمان» @${W} left focus on ${JSON.stringify(backFocus)}, not the chosen time`)
await proceed()
const kept = await ev(`document.querySelector('input[type=tel]')?.value`)
if (kept !== '912 000 0008') fail(`the typed phone came back as «${kept}» after «زمان» and «ادامه»`)
await tap('ارسال کد', { submits: true })
await waitFor(SENT_LABEL, 'the code input (second phone)'); await markCode()
await tap('تأیید و ثبت نوبت', { submits: true })
await waitFor(`!!document.querySelector('[role=alert]')`, 'the empty-code line')
results.push('empty code: ' + await alertText()); await focusedOn(CODE, 'the code after the empty-code line')
await tap('درخواست کد جدید')
await waitFor(`!!document.querySelector('input[type=tel]')`, 'the phone input again')
await tap('ارسال کد', { submits: true })
await waitFor(`!!document.querySelector('[role=alert]')`, 'the cooldown line')
results.push('cooldown: ' + await alertText()); await check('step 3, cooldown'); await shot('04-cooldown')
await tap('انصراف'); await waitFor(`!!${byText('بله')}`, '«بله»'); await shot('06-cancel-ask')
await tap('بله'); await sleep(1500)
results.push('after «بله»: ' + await ev('location.pathname')); await check('after cancel'); await shot('06-after-cancel')

await go('/khadamat/moshavere'); await check('service page'); await shot('07-service')
await go('/nobat/never-existed'); await check('404'); await shot('08-404')
if (!ERROR_ROUTE) fail('skipped: the error page (WALK_ERROR unset)')
else { await go(ERROR_ROUTE); await check('error', { footer: 0 }); await shot('09-error') }

// ---- 320 ----
W = 320; await metrics(W, H)
await go('/nobat'); await check('step 1'); await shot('01-nobat')
await toStep2(TIME_B); await check('step 2, time picked'); await dayNames('initial'); await shot('02-step2-picked')
await tap('نمایش کل ماه'); await check('step 2, month'); await tap('نمایش یک هفته')
await proceed()
await check('step 3, phone'); await shot('03-phone')
await fill('input[type=tel]', '09123456789'); await check('step 3, phone typed'); await phoneFit('912 345 6789'); await shot('03-phone-filled')
await go('/khadamat/moshavere'); await check('service page'); await shot('07-service')
await go('/nobat/never-existed'); await check('404')

// ---- desktop, for the finish review ----
W = 1440
await metrics(W, 900); await toStep2(TIME_B); await check('step 2'); await view('desktop', 1440, 900)
await go('/nobat'); await check('step 1'); await view('desktop-nobat', 1440, 900)
await go('/khadamat/moshavere'); await check('service page'); await view('desktop-service', 1440, 900)

finish()
