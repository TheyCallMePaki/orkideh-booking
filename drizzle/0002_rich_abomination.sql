ALTER TABLE "businesses" ALTER COLUMN "name" SET DATA TYPE varchar(120);--> statement-breakpoint
ALTER TABLE "businesses" ALTER COLUMN "name" SET DEFAULT 'کلینیک';--> statement-breakpoint
ALTER TABLE "businesses" ALTER COLUMN "timezone" SET DATA TYPE varchar(64);--> statement-breakpoint
ALTER TABLE "businesses" ALTER COLUMN "timezone" SET DEFAULT 'Asia/Tehran';