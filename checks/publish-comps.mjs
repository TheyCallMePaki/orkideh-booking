// Turns a static comp page (docs/*.html) into a file the Artifact tool can publish for Iliya.
// Why: an Artifact loads fonts only from Google Fonts, so Estedad must travel as data URIs or it
// silently falls back; the publish skeleton supplies <html>/<head>/<body>, so only the <style> and
// the body's content go in; and the comp's 1301px desktop sheet has to wrap on a phone.
// Node only; no npm. The doc stays the source; the output is a build product under .tmp/.
//
// usage: node checks/publish-comps.mjs docs/booking-directions.html .tmp/publish/booking-comps.html "Orkideh Booking Comps" [d1,d3]
//        the optional last argument hides those phones (and their labels), e.g. the looks he turned down;
//        then publish the output path with the Artifact tool (same path, or `url`, to keep the link)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const [src, out, title, hide = ''] = process.argv.slice(2)
if (!src || !out || !title) throw new Error('usage: publish-comps.mjs <doc.html> <out.html> "<title>"')
const html = readFileSync(src, 'utf8')

let fonts = 0
const style = html
  .match(/<style>([\s\S]*?)<\/style>/)[1]
  .replace(/url\((\.\.\/[^)]+\.woff2)\)/g, (_, rel) => {
    fonts++
    return `url(data:font/woff2;base64,${readFileSync(resolve(dirname(src), rel)).toString('base64')})`
  })
if (fonts === 0) throw new Error('no font url() found: the comp would publish with a fallback face')
if (/url\((?!data:)/.test(style)) throw new Error('a url() outside data: is left; the Artifact CSP would block it')

const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/)[1]
const lang = html.match(/<html[^>]*lang="([^"]+)"/)?.[1] ?? 'fa'
const dir = html.match(/<html[^>]*dir="([^"]+)"/)?.[1] ?? 'rtl'

const overrides = `
/* publish overrides: the sheet wraps instead of forcing a 1301px desktop */
html,body{background:#e5e5ef}
body{min-width:0;padding:40px 40px 64px}
.row{flex-wrap:wrap;row-gap:48px}
@media (max-width:700px){
  body{padding:24px 16px 48px}
  .sheet-head{flex-direction:column;gap:4px}
  .row{gap:32px}
  .pal-t{display:block;overflow-x:auto}
}
@media (max-width:420px){.phone{zoom:.9}}
${hide.split(',').filter(Boolean).map((id) => `div:has(> .phone#${id}){display:none}`).join('\n')}
`

mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, `<title>${title}</title>\n<style>${style}${overrides}</style>\n<div lang="${lang}" dir="${dir}">${body}</div>\n`)
console.log(`${out}: ${fonts} fonts inlined, ${(readFileSync(out).length / 1024).toFixed(0)}KB`)
