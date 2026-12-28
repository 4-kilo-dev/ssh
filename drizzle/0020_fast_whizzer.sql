CREATE INDEX IF NOT EXISTS "bookings_inquiry_conv_idx" ON "bookings" USING btree ("inquiry_conversation_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bookings_venue_status_start_idx" ON "bookings" USING btree ("venue_id","status","start_time");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bookings_venue_customer_created_idx" ON "bookings" USING btree ("venue_id","customer_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "inquiry_msg_conv_unread_idx" ON "inquiry_messages" USING btree ("conversation_id") WHERE "inquiry_messages"."read_at" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_tx_vendor_inquiry_created_idx" ON "payment_transactions" USING btree ("vendor_inquiry_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_tx_payer_created_idx" ON "payment_transactions" USING btree ("payer_account_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_tx_partner_created_idx" ON "payment_transactions" USING btree ("partner_type","partner_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "slot_claims_reference_id_idx" ON "slot_claims" USING btree ("reference_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "slot_claims_hall_status_window_idx" ON "slot_claims" USING btree ("hall_id","status","start_time","end_time");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "vendor_inquiries_vendor_updated_idx" ON "vendor_inquiries" USING btree ("vendor_id","updated_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "vendor_inquiries_customer_updated_idx" ON "vendor_inquiries" USING btree ("customer_id","updated_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "vendor_inquiry_msg_unread_idx" ON "vendor_inquiry_messages" USING btree ("inquiry_id") WHERE "vendor_inquiry_messages"."read_at" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "vendors_owner_created_idx" ON "vendors" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "vendors_public_listing_idx" ON "vendors" USING btree ("status","application_status","category","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "vendors_area_idx" ON "vendors" USING btree ("area");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "venue_members_account_active_idx" ON "venue_members" USING btree ("account_id","is_active");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "venues_manager_id_idx" ON "venues" USING btree ("manager_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "venues_status_area_type_idx" ON "venues" USING btree ("listing_status","area","type");