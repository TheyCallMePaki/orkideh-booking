# Orkideh Booking

A Persian, right-to-left appointment booking application built with Next.js, TypeScript, PostgreSQL, and Drizzle. It includes a public booking flow and an admin interface for scheduling and service management.

## Local development

1. Install the dependencies with `npm ci`.
2. Copy `.env.local.example` to `.env.local` and set `DATABASE_URL` to your own development database.
3. Export that development `DATABASE_URL` in the shell, run `npm run db:migrate`, and then start the app with `npm run dev`. Open [localhost:3000](http://localhost:3000).

Run `npm test` for the unit tests and `npm run typecheck` for TypeScript checks.

Production builds enable admin routes when the deployment sets `ADMIN_AUTH_READY=1` at build time. Provide the production database connection through the deployment environment.

Source code is under the [MIT license](LICENSE). The bundled Estedad fonts retain their [SIL Open Font License](src/app/fonts/estedad/OFL.txt).
