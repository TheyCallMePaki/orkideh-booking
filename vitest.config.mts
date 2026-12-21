import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    globals: true,
    // .tmp/ is gitignored scratch, where a reviewer's repro lives; a test there asserting a bug
    // since fixed failed the whole suite (4b review, 2026-10-10).
    exclude: [...configDefaults.exclude, '.tmp/**'],
    // Booting PGlite (Postgres in WASM) costs seconds on a cold start, and
    // several test files do it at once.
    //
    // Raised from 60s on 2026-08-16. Every file with a database stands up its
    // own PGlite and replays every migration into it, so the cost grows with
    // the schema — at 17 migrations, seven files at once exceeded a minute and
    // failed in `beforeAll` while passing individually.
    //
    // This is a clock, not a claim: no assertion is weakened by it. The cost is
    // that a genuinely hung hook now takes three minutes to say so.
    hookTimeout: 180_000,
    testTimeout: 30_000,
    // Pinned because the default worker count swaps depending on which
    // machine this runs on, and the standing command
    // (`npm test -- --maxWorkers=2`) already passes this flag on the CLI —
    // baking it in here too would make vitest reject the flag twice.
    maxWorkers: 2,
  },
  resolve: {
    alias: { '@': resolve(__dirname, './src') },
  },
})
