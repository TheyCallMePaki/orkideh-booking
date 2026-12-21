// Builds a spec review page for Iliya: a hand-written summary page (docs/*-review.html) with the
// spec's markdown rendered into its `<!-- SPEC -->` slot, and Estedad inlined as data URIs.
// Why: he reviews pages, not repo files; an Artifact loads fonts only from Google Fonts, so Estedad
// must travel inline or the Persian silently falls back; and the spec stays the one source, so the
// page never carries a retyped copy of it. Node only; no npm. The output is a build product under .tmp/.
//
// usage: node checks/publish-spec.mjs docs/phase-4b-review.html docs/superpowers/specs/<spec>.md .tmp/publish/<out>.html
//        then publish the output path with the Artifact tool (same path, or `url`, to keep the link)
//
// The markdown renderer covers what the specs use: #–### headings, ---, pipe tables, - and 1. lists
// with indented continuation lines, ``` fences, paragraphs, `code` and **bold**. Anything else
// renders as plain paragraph text, so read the published page once.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const [page, spec, out] = process.argv.slice(2)
if (!page || !spec || !out) throw new Error('usage: publish-spec.mjs <review.html> <spec.md> <out.html>')

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function inline(s) {
  const codes = []
  let t = esc(s).replace(/\\\|/g, '|').replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`)
  t = t.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`)
}

const cells = (row) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim())
const isBlockStart = (l) => /^(#{1,3} |```|\||- |\d+\. |---+$)/.test(l)

function render(md) {
  const lines = md.split('\n')
  const html = []
  let i = 0
  while (i < lines.length) {
    const l = lines[i]
    if (!l.trim()) { i++; continue }
    if (l.startsWith('```')) {
      const body = []
      for (i++; i < lines.length && !lines[i].startsWith('```'); i++) body.push(lines[i])
      if (i === lines.length) throw new Error('unclosed ``` fence')
      html.push(`<pre><code>${esc(body.join('\n'))}</code></pre>`)
      i++
    } else if (/^#{1,3} /.test(l)) {
      const level = l.match(/^#+/)[0].length + 1 // the spec's # is the page's h2
      html.push(`<h${level}>${inline(l.replace(/^#+ /, ''))}</h${level}>`)
      i++
    } else if (/^---+$/.test(l)) {
      html.push('<hr>')
      i++
    } else if (l.startsWith('|')) {
      const rows = []
      for (; i < lines.length && lines[i].startsWith('|'); i++) rows.push(lines[i])
      if (rows.length < 2 || !/^\|[\s:|-]+\|$/.test(rows[1].trim())) throw new Error(`table without a separator row: ${rows[0]}`)
      const head = cells(rows[0]).map((c) => `<th>${inline(c)}</th>`).join('')
      const body = rows.slice(2).map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')
      html.push(`<div class="scroll"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`)
    } else if (/^(- |\d+\. )/.test(l)) {
      const ordered = /^\d/.test(l)
      const items = []
      for (; i < lines.length; i++) {
        const m = lines[i]
        if (/^(- |\d+\. )/.test(m)) items.push(m.replace(/^(- |\d+\. )/, ''))
        else if (/^\s+\S/.test(m)) items[items.length - 1] += ' ' + m.trim()
        else break
      }
      const tag = ordered ? 'ol' : 'ul'
      html.push(`<${tag}>${items.map((it) => `<li>${inline(it)}</li>`).join('')}</${tag}>`)
    } else {
      const para = []
      for (; i < lines.length && lines[i].trim() && !(para.length && isBlockStart(lines[i])); i++) para.push(lines[i].trim())
      html.push(`<p>${inline(para.join(' '))}</p>`)
    }
  }
  return html.join('\n')
}

let doc = readFileSync(page, 'utf8')
if (doc.split('<!-- SPEC -->').length !== 2) throw new Error('the review page needs exactly one <!-- SPEC --> slot')
doc = doc.replace('<!-- SPEC -->', () => render(readFileSync(spec, 'utf8')))

let fonts = 0
doc = doc.replace(/url\((\.\.\/[^)]+\.woff2)\)/g, (_, rel) => {
  fonts++
  return `url(data:font/woff2;base64,${readFileSync(resolve(dirname(page), rel)).toString('base64')})`
})
if (fonts === 0) throw new Error('no font url() found: the Persian would publish in a fallback face')
if (/url\((?!data:)/.test(doc)) throw new Error('a url() outside data: is left; the Artifact CSP would block it')

mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, doc)
console.log(`${out}: ${fonts} fonts inlined, ${(Buffer.byteLength(doc) / 1024).toFixed(0)}KB`)
