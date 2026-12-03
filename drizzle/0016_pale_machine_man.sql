CREATE TYPE "public"."credit_ledger_entry_type" AS ENUM('initial_grant', 'topup', 'booking_commission_debit', 'vendor_commission_debit', 'delta_commission_debit', 'admin_reversal', 'admin_adjustment');--> statement-breakpoint
CREATE TYPE "public"."moderation_rule_action" AS ENUM('warn_and_flag', 'redact_and_warn', 'block_message');--> statement-breakpoint
CREATE TYPE "public"."moderation_rule_type" AS ENUM('keyword', 'regex', 'allowlist');--> statement-breakpoint
ALTER TYPE "public"."payment_collector" ADD VALUE 'vendor' BEFORE 'gateway';--> statement-breakpoint
ALTER TYPE "public"."payment_provider" ADD VALUE 'awash';--> statement-breakpoint
ALTER TYPE "public"."payment_provider" ADD VALUE 'abyssinia';--> statement-breakpoint
ALTER TYPE "public"."payment_provider" ADD VALUE 'dashen';--> statement-breakpoint
ALTER TYPE "public"."payment_provider" ADD VALUE 'other_bank';--> statement-breakpoint
ALTER TYPE "public"."payment_purpose" ADD VALUE 'credit_topup';--> statement-breakpoint
ALTER TYPE "public"."payment_purpose" ADD VALUE 'vendor_deal_payment';--> statement-breakpoint
ALTER TYPE "public"."payout_account_provider" ADD VALUE 'awash';--> statement-breakpoint
ALTER TYPE "public"."payout_account_provider" ADD VALUE 'abyssinia';--> statement-breakpoint
ALTER TYPE "public"."payout_account_provider" ADD VALUE 'dashen';--> statement-breakpoint
ALTER TYPE "public"."payout_account_provider" ADD VALUE 'other_bank';--> statement-breakpoint
CREATE TABLE "category_monetization_configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"partner_type" "partner_type" NOT NULL,
	"category" text NOT NULL,
	"commission_type" "commission_type" DEFAULT 'percentage' NOT NULL,
	"commission_value" integer DEFAULT 3 NOT NULL,
	"min_price_floor_pct" integer DEFAULT 70 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chat_moderation_flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"thread_type" text NOT NULL,
	"thread_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"sender_id" uuid NOT NULL,
	"sender_role" text NOT NULL,
	"partner_type" "partner_type" NOT NULL,
	"partner_id" uuid NOT NULL,
	"matched_reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"matched_rule_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"message_preview" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"reviewed_by_id" uuid,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chat_moderation_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"rule_type" "moderation_rule_type" NOT NULL,
	"pattern" text NOT NULL,
	"action" "moderation_rule_action" DEFAULT 'warn_and_flag' NOT NULL,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "partner_credit_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wallet_id" uuid NOT NULL,
	"partner_type" "partner_type" NOT NULL,
	"partner_id" uuid NOT NULL,
	"entry_type" "credit_ledger_entry_type" NOT NULL,
	"amount_etb" integer NOT NULL,
	"balance_after_etb" integer NOT NULL,
	"gross_base_etb" integer,
	"commission_rate_value" integer,
	"idempotency_key" text NOT NULL,
	"reference_type" text,
	"reference_id" uuid,
	"payment_transaction_id" uuid,
	"actor_id" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "partner_credit_ledger_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "partner_credit_wallets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"partner_type" "partner_type" NOT NULL,
	"partner_id" uuid NOT NULL,
	"balance_etb" integer DEFAULT 0 NOT NULL,
	"promo_granted_etb" integer DEFAULT 0 NOT NULL,
	"total_topup_etb" integer DEFAULT 0 NOT NULL,
	"total_commission_deducted_etb" integer DEFAULT 0 NOT NULL,
	"is_credit_listed" boolean DEFAULT true NOT NULL,
	"low_credit_alerted_at" timestamp with time zone,
	"delisted_alerted_at" timestamp with time zone,
	"last_worker_call_at" timestamp with time zone,
	"last_worker_call_by_id" uuid,
	"worker_call_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "partner_receiving_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"partner_type" "partner_type" NOT NULL,
	"partner_id" uuid NOT NULL,
	"provider" "payout_account_provider" NOT NULL,
	"bank_name" text,
	"account_holder_name" text NOT NULL,
	"account_number" text NOT NULL,
	"is_primary" boolean DEFAULT true NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vendor_inquiry_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"inquiry_id" uuid NOT NULL,
	"sender_id" uuid NOT NULL,
	"content" text NOT NULL,
	"attachment_url" text,
	"quoted_total_etb" integer,
	"quoted_deposit_etb" integer,
	"moderation_flagged" boolean DEFAULT false NOT NULL,
	"moderation_warning_code" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "platform_settings" ALTER COLUMN "default_settlement_mode" SET DEFAULT 'direct_to_venue';--> statement-breakpoint
ALTER TABLE "platform_settings" ALTER COLUMN "default_commission_value" SET DEFAULT 3;--> statement-breakpoint
ALTER TABLE "platform_settings" ALTER COLUMN "default_commission_basis" SET DEFAULT 'subtotal';--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "agreed_total_etb" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "commissioned_amount_etb" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "hold_stage" text DEFAULT 'requested' NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "checkout_hold_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "verification_escalates_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "inquiry_conversation_id" uuid;--> statement-breakpoint
ALTER TABLE "inquiry_messages" ADD COLUMN "attachment_url" text;--> statement-breakpoint
ALTER TABLE "inquiry_messages" ADD COLUMN "quoted_total_etb" integer;--> statement-breakpoint
ALTER TABLE "inquiry_messages" ADD COLUMN "quoted_deposit_etb" integer;--> statement-breakpoint
ALTER TABLE "inquiry_messages" ADD COLUMN "moderation_flagged" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "inquiry_messages" ADD COLUMN "moderation_warning_code" text;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN "vendor_inquiry_id" uuid;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN "receiving_account_id" uuid;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN "receiving_account_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN "agreed_total_etb" integer;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN "receipt_image_url" text;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN "verification_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN "disputed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN "dispute_reason" text;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN "ops_override_reason" text;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "initial_venue_credit_etb" integer DEFAULT 10000 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "initial_vendor_credit_etb" integer DEFAULT 10000 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "relisting_floor_etb" integer DEFAULT 3000 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "low_credit_threshold_etb" integer DEFAULT 2500 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "min_credit_topup_etb" integer DEFAULT 1000 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "venue_min_price_floor_pct" integer DEFAULT 80 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "vendor_min_price_floor_pct" integer DEFAULT 70 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "checkout_hold_minutes" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "payment_verification_sla_hours" integer DEFAULT 24 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "onboarding_grace_days" integer DEFAULT 120 NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_inquiries" ADD COLUMN "quoted_total_etb" integer;--> statement-breakpoint
ALTER TABLE "vendor_inquiries" ADD COLUMN "quoted_deposit_etb" integer;--> statement-breakpoint
ALTER TABLE "vendor_inquiries" ADD COLUMN "agreed_total_etb" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_inquiries" ADD COLUMN "amount_paid_etb" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_inquiries" ADD COLUMN "commissioned_amount_etb" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_inquiries" ADD COLUMN "checkout_hold_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "commission_type_override" "commission_type";--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "commission_value_override" integer;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "min_price_floor_pct_override" integer;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "min_price_floor_pct_override" integer;--> statement-breakpoint
ALTER TABLE "chat_moderation_flags" ADD CONSTRAINT "chat_moderation_flags_sender_id_accounts_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_moderation_flags" ADD CONSTRAINT "chat_moderation_flags_reviewed_by_id_accounts_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_moderation_rules" ADD CONSTRAINT "chat_moderation_rules_created_by_id_accounts_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_credit_ledger" ADD CONSTRAINT "partner_credit_ledger_wallet_id_partner_credit_wallets_id_fk" FOREIGN KEY ("wallet_id") REFERENCES "public"."partner_credit_wallets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_credit_ledger" ADD CONSTRAINT "partner_credit_ledger_payment_transaction_id_payment_transactions_id_fk" FOREIGN KEY ("payment_transaction_id") REFERENCES "public"."payment_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_credit_ledger" ADD CONSTRAINT "partner_credit_ledger_actor_id_accounts_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_credit_wallets" ADD CONSTRAINT "partner_credit_wallets_last_worker_call_by_id_accounts_id_fk" FOREIGN KEY ("last_worker_call_by_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_inquiry_messages" ADD CONSTRAINT "vendor_inquiry_messages_inquiry_id_vendor_inquiries_id_fk" FOREIGN KEY ("inquiry_id") REFERENCES "public"."vendor_inquiries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_inquiry_messages" ADD CONSTRAINT "vendor_inquiry_messages_sender_id_accounts_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "category_monetization_configs_partner_cat_idx" ON "category_monetization_configs" USING btree ("partner_type","category");--> statement-breakpoint
CREATE INDEX "chat_moderation_flags_status_created_idx" ON "chat_moderation_flags" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "chat_moderation_flags_thread_idx" ON "chat_moderation_flags" USING btree ("thread_type","thread_id");--> statement-breakpoint
CREATE INDEX "chat_moderation_rules_active_type_idx" ON "chat_moderation_rules" USING btree ("is_active","rule_type");--> statement-breakpoint
CREATE INDEX "partner_credit_ledger_wallet_created_idx" ON "partner_credit_ledger" USING btree ("wallet_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "partner_credit_wallets_partner_unique_idx" ON "partner_credit_wallets" USING btree ("partner_type","partner_id");--> statement-breakpoint
CREATE INDEX "partner_receiving_accounts_partner_active_idx" ON "partner_receiving_accounts" USING btree ("partner_type","partner_id","is_active");--> statement-breakpoint
CREATE INDEX "vendor_inquiry_msg_inquiry_created_idx" ON "vendor_inquiry_messages" USING btree ("inquiry_id","created_at");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_inquiry_conversation_id_inquiry_conversations_id_fk" FOREIGN KEY ("inquiry_conversation_id") REFERENCES "public"."inquiry_conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_vendor_inquiry_id_vendor_inquiries_id_fk" FOREIGN KEY ("vendor_inquiry_id") REFERENCES "public"."vendor_inquiries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_receiving_account_id_partner_receiving_accounts_id_fk" FOREIGN KEY ("receiving_account_id") REFERENCES "public"."partner_receiving_accounts"("id") ON DELETE set null ON UPDATE no action;