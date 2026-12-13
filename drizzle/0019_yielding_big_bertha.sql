CREATE TABLE "partner_faqs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"partner_type" "partner_type" NOT NULL,
	"partner_id" uuid NOT NULL,
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inquiry_messages" ADD COLUMN "is_auto_reply" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_inquiry_messages" ADD COLUMN "is_auto_reply" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "partner_faqs" ADD CONSTRAINT "partner_faqs_created_by_id_accounts_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "partner_faqs_partner_active_order_idx" ON "partner_faqs" USING btree ("partner_type","partner_id","is_active","sort_order");