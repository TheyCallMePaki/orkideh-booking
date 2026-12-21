CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
CREATE TYPE "public"."appointment_status" AS ENUM('held', 'pending_payment', 'confirmed', 'completed', 'no_show', 'cancelled', 'released', 'refunded');--> statement-breakpoint
CREATE TABLE "appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contact_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"staff_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"blocks_from" timestamp with time zone NOT NULL,
	"blocks_until" timestamp with time zone NOT NULL,
	"status" "appointment_status" NOT NULL,
	"source" varchar(20) DEFAULT 'site' NOT NULL,
	"price_toman" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appointments_ordered" CHECK ("appointments"."ends_at" > "appointments"."starts_at"),
	CONSTRAINT "appointments_blocks_cover" CHECK ("appointments"."blocks_from" <= "appointments"."starts_at" AND "appointments"."blocks_until" >= "appointments"."ends_at"),
	CONSTRAINT "appointments_price_non_negative" CHECK ("appointments"."price_toman" >= 0)
);
--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appointments_staff_blocks_idx" ON "appointments" USING btree ("staff_id","blocks_from","blocks_until");--> statement-breakpoint
CREATE INDEX "appointments_contact_starts_idx" ON "appointments" USING btree ("contact_id","starts_at");
--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_no_overlap" EXCLUDE USING gist (
  "staff_id" WITH =,
  tstzrange("blocks_from", "blocks_until", '[)') WITH &&
) WHERE ("status" IN ('held', 'pending_payment', 'confirmed'));