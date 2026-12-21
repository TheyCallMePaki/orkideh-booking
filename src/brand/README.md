# Brand assets

Drop the Orkideh logo here. This folder survives the Next.js scaffold (which creates
`src/app/`), so nothing will overwrite it.

## What is most useful, in order

1. **A real vector** — if the tool that made it can emit one.
2. **The highest-resolution PNG available** — better than a bad SVG. A trace can always be
   made later; resolution cannot be recovered.

## Before it gets inlined, it gets checked

An SVG that came out of an AI image tool is almost always an **auto-trace** — a raster
wearing vector clothes. The tell is dozens of machine-generated paths at eight decimal
places, many distinct fills where the design has two or three, a baked-in background
rectangle, and no `viewBox`. Four such files once arrived at 84–98 KB each against a
document that was 19 KB gzipped in total.

So on arrival: **path count, decimal precision, number of distinct fills.** A real logo is a
handful of paths and two or three colours. A trace is fine as a source to rasterise from,
never to inline.

## What it has to survive

- **16px.** It is the favicon. Marks that look equally simple at full size are not equally
  legible small — render at 16/24/32/48/64/96 and *look*, do not eyeball one size.
- **One colour.** The header mark should take `currentColor`, which means black hides in two
  places: the hex in any `<style>` block, and paths carrying no class at all, which default
  to black and are invisible to a search-and-replace on the hex.
- **The page ground only.** `#fcfdfe`. There is no dark mode on this project, so unlike most
  builds there is exactly one background to be legible against.
- **Not colliding with the palette.** Accent is lapis `#101d6b` since 2026-09-30 (teal `#0a6d6d`
  from 2026-09-23; پلوم `#5b2d82` when this was written). The header mark and favicon follow the site colour; the
  master logo stays the client's purple until they say otherwise.

## What an early draft looked like (2026-09-10)

Shown as context, **not** as the final logo: a purple-to-violet lotus of overlapping
translucent petals, wordmark beneath.

- **Good news (then):** it sat in the same violet family as the پلوم accent `#5b2d82`. The
  site went teal on 2026-09-23, so the purple artwork no longer matches the palette.
- **Bad news:** gradients plus overlapping alpha do not survive 16px and cannot take
  `currentColor`. If the final mark keeps that treatment, **a separate flat simplified mark is
  needed for the favicon and the header** — one or two colours, no transparency, no gradient.

## Licensing

An AI-generated mark can land close to an existing one. Worth a reverse-image check before
it goes on a licensed medical clinic's signage and website — a small risk, but a cheap one
to retire.
