// Element-clip screenshots of a static comp page (docs/*.html) through Chrome's DevTools protocol.
// Why not checks/shots.sh or a narrow headless window: headless Chrome lays an RTL page out wider
// than a phone-width capture and RTL content starts at the right, so the right edge gets cut
// (CONTEXT.md, 2026-09-21/23). A clip around the element at a wide window, DPR 2, after
// document.fonts.ready, is the shot that matches the page. Node's built-in WebSocket + fetch; no npm.
//
// usage: node checks/comp-shots.mjs docs/booking-directions.html .tmp/shots/comps s1 s3 d2
//        (the ids are the .phone elements' ids; prints each font's load status and page overflow first)
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'

const [file, outDir, ...ids] = process.argv.slice(2)
mkdirSync(outDir, { recursive: true })
const port = 9333
const profile = mkdtempSync(join(tmpdir(), 'shoot-'))
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--window-size=1440,1000', '--hide-scrollbars', '--allow-file-access-from-files', 'about:blank',
], { stdio: 'ignore' })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let target
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200)
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page') } catch {}
}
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
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value

await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 2, mobile: false })
await send('Page.navigate', { url: 'file://' + resolve(file) })
await sleep(800)
await evaluate('document.fonts.ready.then(() => document.fonts.size)')
await sleep(300)
const report = await evaluate(`(() => {
  const out = {}
  for (const f of document.fonts) out[f.family + ' ' + f.weight + ' ' + f.unicodeRange.slice(0, 8)] = f.status
  out.overflowX = document.documentElement.scrollWidth - document.documentElement.clientWidth
  return out
})()`)
console.log(JSON.stringify(report))

for (const id of ids) {
  const r = await evaluate(`(() => { const b = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect(); return { x: b.left + scrollX, y: b.top + scrollY, w: b.width, h: b.height } })()`)
  const pad = 24
  const shot = await send('Page.captureScreenshot', {
    format: 'png', captureBeyondViewport: true,
    clip: { x: r.x - pad, y: r.y - pad, width: r.w + pad * 2, height: r.h + pad * 2, scale: 1 },
  })
  const out = join(outDir, `${id}.png`)
  writeFileSync(out, Buffer.from(shot.data, 'base64'))
  console.log(id, Math.round(r.w), 'x', Math.round(r.h), '->', out)
}
ws.close()
chrome.kill()
