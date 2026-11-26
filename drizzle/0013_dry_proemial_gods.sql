CREATE TYPE "public"."package_pricing_model" AS ENUM('flat', 'per_guest');--> statement-breakpoint
CREATE TYPE "public"."venue_deposit_type" AS ENUM('percentage', 'fixed');--> statement-breakpoint
CREATE TYPE "public"."venue_listing_status" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TYPE "public"."venue_management_mode" AS ENUM('concierge_managed', 'co_managed', 'self_managed');--> statement-breakpoint
ALTER TYPE "public"."account_role" ADD VALUE 'ops_admin' BEFORE 'super_admin';--> statement-breakpoint
CREATE TABLE "venue_packages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venue_id" uuid NOT NULL,
	"hall_id" uuid,
	"name" text NOT NULL,
	"description" text,
	"pricing_model" "package_pricing_model" DEFAULT 'flat' NOT NULL,
	"price_etb" integer NOT NULL,
	"min_guests" integer,
	"max_guests" integer,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inquiry_conversations" DROP CONSTRAINT "inquiry_conversations_manager_id_accounts_id_fk";
--> statement-breakpoint
ALTER TABLE "venues" DROP CONSTRAINT "venues_manager_id_accounts_id_fk";
--> statement-breakpoint
ALTER TABLE "inquiry_conversations" ALTER COLUMN "manager_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "venues" ALTER COLUMN "manager_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "package_id" uuid;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "package_name" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "unit_price_etb" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "subtotal_etb" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "deposit_required_etb" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "currency" text DEFAULT 'ETB' NOT NULL;--> statement-breakpoint
ALTER TABLE "halls" ADD COLUMN "price_per_day_etb" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "halls" ADD COLUMN "morning_price_etb" integer;--> statement-breakpoint
ALTER TABLE "halls" ADD COLUMN "evening_price_etb" integer;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "management_mode" "venue_management_mode" DEFAULT 'co_managed' NOT NULL;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "listing_status" "venue_listing_status" DEFAULT 'published' NOT NULL;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "starting_price_etb" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "deposit_type" "venue_deposit_type" DEFAULT 'percentage' NOT NULL;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "deposit_value" integer DEFAULT 25 NOT NULL;--> statement-breakpoint
ALTER TABLE "venue_packages" ADD CONSTRAINT "venue_packages_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_packages" ADD CONSTRAINT "venue_packages_hall_id_halls_id_fk" FOREIGN KEY ("hall_id") REFERENCES "public"."halls"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "venue_packages_venue_active_idx" ON "venue_packages" USING btree ("venue_id","is_active","sort_order");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_package_id_venue_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."venue_packages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inquiry_conversations" ADD CONSTRAINT "inquiry_conversations_manager_id_accounts_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venues" ADD CONSTRAINT "venues_manager_id_accounts_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "venues_listing_status_idx" ON "venues" USING btree ("listing_status");--> statement-breakpoint
CREATE INDEX "venues_management_mode_idx" ON "venues" USING btree ("management_mode");