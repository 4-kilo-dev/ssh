CREATE TYPE "public"."commission_basis" AS ENUM('payment', 'subtotal');--> statement-breakpoint
CREATE TYPE "public"."commission_collection_method" AS ENUM('withheld_from_payout', 'invoiced_to_venue', 'split_at_gateway');--> statement-breakpoint
CREATE TYPE "public"."commission_status" AS ENUM('unbilled', 'invoiced', 'settled', 'waived');--> statement-breakpoint
CREATE TYPE "public"."commission_type" AS ENUM('percentage', 'fixed');--> statement-breakpoint
CREATE TYPE "public"."fee_statement_status" AS ENUM('open', 'paid', 'overdue', 'waived');--> statement-breakpoint
CREATE TYPE "public"."partner_type" AS ENUM('venue', 'vendor');--> statement-breakpoint
CREATE TYPE "public"."payment_collector" AS ENUM('platform', 'venue', 'gateway');--> statement-breakpoint
CREATE TYPE "public"."payment_provider" AS ENUM('telebirr', 'cbe', 'bank_transfer', 'gateway_split');--> statement-breakpoint
CREATE TYPE "public"."payment_purpose" AS ENUM('booking_deposit', 'booking_balance', 'annual_subscription', 'fee_statement', 'premium_boost');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending_verification', 'succeeded', 'rejected', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."payout_account_provider" AS ENUM('cbe', 'telebirr');--> statement-breakpoint
CREATE TYPE "public"."settlement_mode" AS ENUM('platform_collected', 'direct_to_venue', 'gateway_split');--> statement-breakpoint
CREATE TYPE "public"."subscription_status" AS ENUM('onboarding_grace', 'active', 'past_due', 'suspended');--> statement-breakpoint
CREATE TYPE "public"."venue_payout_status" AS ENUM('pending_payout', 'processing', 'paid', 'settled_at_gateway', 'cancelled');--> statement-breakpoint
CREATE TABLE "commission_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venue_id" uuid NOT NULL,
	"booking_id" uuid NOT NULL,
	"payment_transaction_id" uuid,
	"gross_base_etb" integer NOT NULL,
	"commission_type" "commission_type" NOT NULL,
	"commission_value" integer NOT NULL,
	"commission_etb" integer NOT NULL,
	"collection_method" "commission_collection_method" NOT NULL,
	"status" "commission_status" DEFAULT 'unbilled' NOT NULL,
	"statement_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fee_statements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"partner_type" "partner_type" NOT NULL,
	"partner_id" uuid NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"total_amount_etb" integer NOT NULL,
	"paid_amount_etb" integer DEFAULT 0 NOT NULL,
	"status" "fee_statement_status" DEFAULT 'open' NOT NULL,
	"payment_transaction_id" uuid,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payer_account_id" uuid,
	"booking_id" uuid,
	"venue_id" uuid,
	"partner_type" "partner_type",
	"partner_id" uuid,
	"purpose" "payment_purpose" NOT NULL,
	"settlement_mode" "settlement_mode" NOT NULL,
	"collector" "payment_collector" NOT NULL,
	"provider" "payment_provider" NOT NULL,
	"amount_etb" integer NOT NULL,
	"platform_fee_etb" integer DEFAULT 0 NOT NULL,
	"net_venue_amount_etb" integer DEFAULT 0 NOT NULL,
	"gateway_subaccount_id" text,
	"target_reference_id" uuid,
	"reference_code" text NOT NULL,
	"provider_txn_id" text,
	"receipt_note" text,
	"rejection_reason" text,
	"status" "payment_status" DEFAULT 'pending_verification' NOT NULL,
	"verified_by_id" uuid,
	"verified_at" timestamp with time zone,
	"raw_webhook_payload" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_transactions_provider_txn_id_unique" UNIQUE("provider_txn_id")
);
--> statement-breakpoint
CREATE TABLE "platform_settings" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"default_settlement_mode" "settlement_mode" DEFAULT 'platform_collected' NOT NULL,
	"default_commission_type" "commission_type" DEFAULT 'percentage' NOT NULL,
	"default_commission_value" integer DEFAULT 5 NOT NULL,
	"default_commission_basis" "commission_basis" DEFAULT 'payment' NOT NULL,
	"annual_venue_subscription_etb" integer DEFAULT 12000 NOT NULL,
	"annual_vendor_subscription_etb" integer DEFAULT 6000 NOT NULL,
	"premium_boost_price_etb" integer DEFAULT 2500 NOT NULL,
	"premium_boost_duration_days" integer DEFAULT 30 NOT NULL,
	"platform_telebirr_merchant_code" text DEFAULT 'YABOTA-MERCHANT' NOT NULL,
	"platform_telebirr_phone" text DEFAULT '+251911000000' NOT NULL,
	"platform_cbe_account_number" text DEFAULT '1000000000000' NOT NULL,
	"platform_cbe_account_holder" text DEFAULT 'Yabota Events PLC' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"partner_type" "partner_type" NOT NULL,
	"partner_id" uuid NOT NULL,
	"status" "subscription_status" DEFAULT 'onboarding_grace' NOT NULL,
	"annual_fee_etb" integer NOT NULL,
	"current_period_start" timestamp with time zone DEFAULT now() NOT NULL,
	"current_period_end" timestamp with time zone NOT NULL,
	"last_payment_transaction_id" uuid,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "venue_payout_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venue_id" uuid NOT NULL,
	"provider" "payout_account_provider" NOT NULL,
	"account_holder_name" text NOT NULL,
	"account_number" text NOT NULL,
	"merchant_code" text,
	"gateway_provider" text,
	"gateway_subaccount_id" text,
	"is_primary" boolean DEFAULT true NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"verified_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "venue_payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venue_id" uuid NOT NULL,
	"booking_id" uuid,
	"payment_transaction_id" uuid,
	"payout_account_id" uuid,
	"gross_collected_etb" integer NOT NULL,
	"commission_withheld_etb" integer NOT NULL,
	"net_payout_etb" integer NOT NULL,
	"status" "venue_payout_status" DEFAULT 'pending_payout' NOT NULL,
	"transfer_provider" text,
	"transfer_reference" text,
	"disbursed_by_id" uuid,
	"disbursed_at" timestamp with time zone,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "venue_payouts_payment_transaction_id_unique" UNIQUE("payment_transaction_id")
);
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "settlement_mode_snapshot" "settlement_mode";--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "amount_paid_etb" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "hold_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "boost_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "settlement_mode" "settlement_mode";--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "commission_type_override" "commission_type";--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "commission_value_override" integer;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "boost_status" "vendor_boost_status" DEFAULT 'standard' NOT NULL;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "boost_score" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "boost_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "commission_ledger" ADD CONSTRAINT "commission_ledger_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_ledger" ADD CONSTRAINT "commission_ledger_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_ledger" ADD CONSTRAINT "commission_ledger_payment_transaction_id_payment_transactions_id_fk" FOREIGN KEY ("payment_transaction_id") REFERENCES "public"."payment_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_statements" ADD CONSTRAINT "fee_statements_payment_transaction_id_payment_transactions_id_fk" FOREIGN KEY ("payment_transaction_id") REFERENCES "public"."payment_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_payer_account_id_accounts_id_fk" FOREIGN KEY ("payer_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_verified_by_id_accounts_id_fk" FOREIGN KEY ("verified_by_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_last_payment_transaction_id_payment_transactions_id_fk" FOREIGN KEY ("last_payment_transaction_id") REFERENCES "public"."payment_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_payout_accounts" ADD CONSTRAINT "venue_payout_accounts_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_payout_accounts" ADD CONSTRAINT "venue_payout_accounts_verified_by_id_accounts_id_fk" FOREIGN KEY ("verified_by_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_payouts" ADD CONSTRAINT "venue_payouts_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_payouts" ADD CONSTRAINT "venue_payouts_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_payouts" ADD CONSTRAINT "venue_payouts_payment_transaction_id_payment_transactions_id_fk" FOREIGN KEY ("payment_transaction_id") REFERENCES "public"."payment_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_payouts" ADD CONSTRAINT "venue_payouts_payout_account_id_venue_payout_accounts_id_fk" FOREIGN KEY ("payout_account_id") REFERENCES "public"."venue_payout_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_payouts" ADD CONSTRAINT "venue_payouts_disbursed_by_id_accounts_id_fk" FOREIGN KEY ("disbursed_by_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "commission_ledger_venue_status_idx" ON "commission_ledger" USING btree ("venue_id","status");--> statement-breakpoint
CREATE INDEX "commission_ledger_booking_idx" ON "commission_ledger" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "fee_statements_partner_status_idx" ON "fee_statements" USING btree ("partner_type","partner_id","status");--> statement-breakpoint
CREATE INDEX "payment_tx_booking_created_idx" ON "payment_transactions" USING btree ("booking_id","created_at");--> statement-breakpoint
CREATE INDEX "payment_tx_venue_created_idx" ON "payment_transactions" USING btree ("venue_id","created_at");--> statement-breakpoint
CREATE INDEX "payment_tx_status_created_idx" ON "payment_transactions" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "subscriptions_partner_unique_idx" ON "subscriptions" USING btree ("partner_type","partner_id");--> statement-breakpoint
CREATE INDEX "venue_payout_accounts_venue_primary_idx" ON "venue_payout_accounts" USING btree ("venue_id","is_primary");--> statement-breakpoint
CREATE INDEX "venue_payouts_venue_status_idx" ON "venue_payouts" USING btree ("venue_id","status");--> statement-breakpoint
CREATE INDEX "venue_payouts_status_created_idx" ON "venue_payouts" USING btree ("status","created_at");