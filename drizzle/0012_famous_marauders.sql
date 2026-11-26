CREATE INDEX "audit_logs_target_created_idx" ON "audit_logs" USING btree ("target_type","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_actor_created_idx" ON "audit_logs" USING btree ("actor_id","created_at");--> statement-breakpoint
CREATE INDEX "bookings_venue_created_idx" ON "bookings" USING btree ("venue_id","created_at");--> statement-breakpoint
CREATE INDEX "bookings_customer_created_idx" ON "bookings" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE INDEX "inquiry_conv_venue_updated_idx" ON "inquiry_conversations" USING btree ("venue_id","updated_at");--> statement-breakpoint
CREATE INDEX "inquiry_conv_customer_updated_idx" ON "inquiry_conversations" USING btree ("customer_id","updated_at");--> statement-breakpoint
CREATE INDEX "inquiry_msg_conv_created_idx" ON "inquiry_messages" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE INDEX "sessions_account_id_idx" ON "sessions" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "slot_claims_hall_status_idx" ON "slot_claims" USING btree ("hall_id","status");--> statement-breakpoint
CREATE INDEX "support_tickets_status_created_idx" ON "support_tickets" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "support_tickets_author_created_idx" ON "support_tickets" USING btree ("author_id","created_at");