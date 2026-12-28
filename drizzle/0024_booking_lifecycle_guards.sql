ALTER TYPE "public"."credit_ledger_entry_type" ADD VALUE IF NOT EXISTS 'renegotiation_credit';
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "checkout_hold_renewals" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "verification_escalated_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "payment_issue_flag" text;
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "cancelled_late" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "deposit_retained_etb" integer DEFAULT 0 NOT NULL;
