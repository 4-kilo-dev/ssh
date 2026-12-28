ALTER TABLE "platform_settings" ALTER COLUMN "checkout_hold_minutes" SET DEFAULT 30;--> statement-breakpoint
UPDATE "platform_settings" SET "checkout_hold_minutes" = 30 WHERE "checkout_hold_minutes" = 10;
