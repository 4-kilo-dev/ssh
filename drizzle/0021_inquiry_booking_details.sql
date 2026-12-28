ALTER TABLE "inquiry_conversations" ADD COLUMN IF NOT EXISTS "event_date" text;--> statement-breakpoint
ALTER TABLE "inquiry_conversations" ADD COLUMN IF NOT EXISTS "event_start_time" text;--> statement-breakpoint
ALTER TABLE "inquiry_conversations" ADD COLUMN IF NOT EXISTS "event_end_time" text;--> statement-breakpoint
ALTER TABLE "inquiry_conversations" ADD COLUMN IF NOT EXISTS "guest_count" integer NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE "inquiry_conversations" ADD COLUMN IF NOT EXISTS "booking_decision" text NOT NULL DEFAULT 'pending';--> statement-breakpoint
ALTER TABLE "inquiry_conversations" ADD COLUMN IF NOT EXISTS "decline_reason" text;
