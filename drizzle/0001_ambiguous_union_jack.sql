ALTER TABLE "businesses" ALTER COLUMN "name" SET DEFAULT 'کلینیک';--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "settings" jsonb NOT NULL;