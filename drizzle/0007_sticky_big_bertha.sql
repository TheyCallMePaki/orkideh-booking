CREATE TYPE "public"."price_basis" AS ENUM('fixed', 'per_session');--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "slug" varchar(60);--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "price_basis" "price_basis" DEFAULT 'fixed' NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "not_for" varchar(500);--> statement-breakpoint
UPDATE "services" SET "slug" = 'service-' || left(id::text, 8) WHERE "slug" IS NULL;--> statement-breakpoint
ALTER TABLE "services" ALTER COLUMN "slug" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "services_slug_uniq" ON "services" USING btree ("slug");--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_slug_format" CHECK ("services"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
