# Checks — copy these into a new project

Four things that close the failure modes that actually cost time. Copy in at the
**start** of a project; added later they never catch up.

| File | Put it | Run it |
|---|---|---|
| `wiring.test.ts` | `src/__tests__/` | with the normal suite |
| `weight.mjs` | `checks/` | `node checks/weight.mjs` after `next build` |
| `smoke.sh` | `checks/` | `./checks/smoke.sh` |
| `shots.sh` | `checks/` | `./checks/shots.sh before` … `after` |

Add to `package.json`:

```json
"scripts": {
  "weight": "node checks/weight.mjs",
  "smoke":  "./checks/smoke.sh",
  "shots":  "./checks/shots.sh"
}
```

**Each needs editing once per project:** the route lists in `smoke.sh` and `shots.sh`,
and the exemptions in `wiring.test.ts`. Budgets in `weight.mjs` are set for a
mobile-first Iranian site — raise them on purpose, never because a build went red.

## What each one is for

- **`wiring.test.ts`** — an API route nothing calls means a feature with no screen.
  RelStatus had three of those, green the whole time.
- **`weight.mjs`** — Iranian mobile data is paid by the megabyte. Budget: 220KB JS per
  route gzipped, 200KB per image, 900KB of images total.
- **`smoke.sh`** — asks the running app for real pages. RelStatus's main screen had
  never once rendered and nothing noticed.
- **`shots.sh`** — jsdom has no layout engine, so visual defects are invisible to the
  suite *by construction*. Five shipped past green tests in RelStatus.

**None of these replace looking.** They make the failures loud enough to notice.
