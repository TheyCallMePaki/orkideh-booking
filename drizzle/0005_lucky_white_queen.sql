CREATE TABLE "breaks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"weekday" integer NOT NULL,
	"start_minutes" integer NOT NULL,
	"end_minutes" integer NOT NULL,
	CONSTRAINT "breaks_weekday_range" CHECK ("breaks"."weekday" BETWEEN 0 AND 6),
	CONSTRAINT "breaks_bounds" CHECK ("breaks"."start_minutes" >= 0 AND "breaks"."end_minutes" <= 1440),
	CONSTRAINT "breaks_ordered" CHECK ("breaks"."end_minutes" > "breaks"."start_minutes")
);
--> statement-breakpoint
CREATE TABLE "time_off" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"reason" varchar(200),
	CONSTRAINT "time_off_ordered" CHECK ("time_off"."ends_at" > "time_off"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "working_hours" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"weekday" integer NOT NULL,
	"start_minutes" integer NOT NULL,
	"end_minutes" integer NOT NULL,
	CONSTRAINT "working_hours_weekday_range" CHECK ("working_hours"."weekday" BETWEEN 0 AND 6),
	CONSTRAINT "working_hours_bounds" CHECK ("working_hours"."start_minutes" >= 0 AND "working_hours"."end_minutes" <= 1440),
	CONSTRAINT "working_hours_ordered" CHECK ("working_hours"."end_minutes" > "working_hours"."start_minutes")
);
--> statement-breakpoint
ALTER TABLE "breaks" ADD CONSTRAINT "breaks_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "working_hours" ADD CONSTRAINT "working_hours_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "breaks_staff_weekday_idx" ON "breaks" USING btree ("staff_id","weekday");--> statement-breakpoint
CREATE INDEX "time_off_staff_range_idx" ON "time_off" USING btree ("staff_id","starts_at","ends_at");--> statement-breakpoint
CREATE INDEX "working_hours_staff_weekday_idx" ON "working_hours" USING btree ("staff_id","weekday");