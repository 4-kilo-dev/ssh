/**
 * Drizzle schema — single source of truth for the database structure.
 *
 * Phase 0: healthCheck table for pipeline verification.
 * Phase 1: accounts and credentials tables with identity-vs-credential separation.
 */
import { sql } from "drizzle-orm";
import { pgTable, serial, text, timestamp, uuid, pgEnum, boolean, jsonb, integer, uniqueIndex, index } from "drizzle-orm/pg-core";

// Phase 0: Health check table for pipeline verification
export const healthCheck = pgTable("health_check", {
  id: serial("id").primaryKey(),
  note: text("note").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type HealthCheckRow = typeof healthCheck.$inferSelect;
export type NewHealthCheckRow = typeof healthCheck.$inferInsert;

// Phase 1: Account roles
export const accountRoleEnum = pgEnum("account_role", [
  "user",
  "venue_manager",
  "vendor",
  "ops_admin",
  "super_admin",
]);

export type AccountRole = (typeof accountRoleEnum.enumValues)[number];

// Phase 1: Accounts table — identity anchor (phone + optional telegram_id)
export const accounts = pgTable("accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  role: accountRoleEnum("role").notNull(),
  name: text("name").notNull(),
  phone: text("phone").notNull().unique(),
  email: text("email"),
  telegramId: text("telegram_id").unique(),
  notificationPreferences: jsonb("notification_preferences")
    .$type<Record<string, boolean>>()
    .notNull()
    .default({ booking: true, inquiry: true, payment: true, vendor: true }),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Account = typeof accounts.$inferSelect;
export type NewAccount = typeof accounts.$inferInsert;

// Phase 1: Credentials table — separated 1:1 record holding hashed password
export const credentials = pgTable("credentials", {
  id: uuid("id").defaultRandom().primaryKey(),
  accountId: uuid("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" })
    .unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Credential = typeof credentials.$inferSelect;
export type NewCredential = typeof credentials.$inferInsert;

// Phase 2: Onboarding tokens — short-lived, single-use, signed tokens for setting initial password
export const onboardingTokens = pgTable("onboarding_tokens", {
  id: uuid("id").defaultRandom().primaryKey(),
  accountId: uuid("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type OnboardingToken = typeof onboardingTokens.$inferSelect;
export type NewOnboardingToken = typeof onboardingTokens.$inferInsert;

export type PasswordResetChannel = "telegram_bot" | "telegram_gateway" | "admin_assisted";

export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    channel: text("channel").$type<PasswordResetChannel>().notNull(),
    codeHash: text("code_hash"),
    linkToken: text("link_token").unique(),
    attemptCount: integer("attempt_count").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    issuedByAccountId: uuid("issued_by_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    invalidatedAt: timestamp("invalidated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("password_reset_tokens_account_created_idx").on(table.accountId, table.createdAt),
    index("password_reset_tokens_expires_at_idx").on(table.expiresAt),
  ]
);

export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;
export type NewPasswordResetToken = typeof passwordResetTokens.$inferInsert;

// Phase 2: Sessions table — database-backed server sessions with user-agent & last-seen tracking
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    sessionToken: text("session_token").notNull().unique(),
    userAgent: text("user_agent"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("sessions_account_id_idx").on(table.accountId),
    index("sessions_expires_at_idx").on(table.expiresAt),
  ]
);

export type Session = typeof sessions.$inferSelect;
export type NewSession = typeof sessions.$inferInsert;

// Venue Management Mode, Listing Status, and Deposit Policy Enums
export const venueManagementModeEnum = pgEnum("venue_management_mode", [
  "concierge_managed",
  "co_managed",
  "self_managed",
]);

export type VenueManagementMode = (typeof venueManagementModeEnum.enumValues)[number];

export const venueListingStatusEnum = pgEnum("venue_listing_status", [
  "draft",
  "published",
  "archived",
]);

export type VenueListingStatus = (typeof venueListingStatusEnum.enumValues)[number];

export const venueDepositTypeEnum = pgEnum("venue_deposit_type", [
  "percentage",
  "fixed",
]);

export type VenueDepositType = (typeof venueDepositTypeEnum.enumValues)[number];

export const packagePricingModelEnum = pgEnum("package_pricing_model", [
  "flat",
  "per_guest",
]);

export type PackagePricingModel = (typeof packagePricingModelEnum.enumValues)[number];

// Phase C: Settlement, Payment, Commission, Payout, Fee Statement & Subscription Enums
export const settlementModeEnum = pgEnum("settlement_mode", [
  "platform_collected",
  "direct_to_venue",
  "gateway_split",
]);

export type SettlementMode = (typeof settlementModeEnum.enumValues)[number];

export const commissionTypeEnum = pgEnum("commission_type", [
  "percentage",
  "fixed",
]);

export type CommissionType = (typeof commissionTypeEnum.enumValues)[number];

export const commissionBasisEnum = pgEnum("commission_basis", [
  "payment",
  "subtotal",
]);

export type CommissionBasis = (typeof commissionBasisEnum.enumValues)[number];

export const paymentCollectorEnum = pgEnum("payment_collector", [
  "platform",
  "venue",
  "vendor",
  "gateway",
]);

export type PaymentCollector = (typeof paymentCollectorEnum.enumValues)[number];

export const paymentPurposeEnum = pgEnum("payment_purpose", [
  "booking_deposit",
  "booking_balance",
  "annual_subscription",
  "fee_statement",
  "premium_boost",
  "credit_topup",
  "vendor_deal_payment",
]);

export type PaymentPurpose = (typeof paymentPurposeEnum.enumValues)[number];

export const paymentProviderEnum = pgEnum("payment_provider", [
  "telebirr",
  "cbe",
  "bank_transfer",
  "gateway_split",
  "awash",
  "abyssinia",
  "dashen",
  "other_bank",
]);

export type PaymentProvider = (typeof paymentProviderEnum.enumValues)[number];

export const paymentStatusEnum = pgEnum("payment_status", [
  "pending_verification",
  "succeeded",
  "rejected",
  "refunded",
]);

export type PaymentStatus = (typeof paymentStatusEnum.enumValues)[number];

export const payoutAccountProviderEnum = pgEnum("payout_account_provider", [
  "cbe",
  "telebirr",
  "awash",
  "abyssinia",
  "dashen",
  "other_bank",
]);

export type PayoutAccountProvider = (typeof payoutAccountProviderEnum.enumValues)[number];

export const creditLedgerEntryTypeEnum = pgEnum("credit_ledger_entry_type", [
  "initial_grant",
  "topup",
  "booking_commission_debit",
  "vendor_commission_debit",
  "delta_commission_debit",
  "renegotiation_credit",
  "admin_reversal",
  "admin_adjustment",
]);

export type CreditLedgerEntryType = (typeof creditLedgerEntryTypeEnum.enumValues)[number];

export const moderationRuleTypeEnum = pgEnum("moderation_rule_type", [
  "keyword",
  "regex",
  "allowlist",
]);

export type ModerationRuleType = (typeof moderationRuleTypeEnum.enumValues)[number];

export const moderationRuleActionEnum = pgEnum("moderation_rule_action", [
  "warn_and_flag",
  "redact_and_warn",
  "block_message",
]);

export type ModerationRuleAction = (typeof moderationRuleActionEnum.enumValues)[number];

export const commissionCollectionMethodEnum = pgEnum("commission_collection_method", [
  "withheld_from_payout",
  "invoiced_to_venue",
  "split_at_gateway",
]);

export type CommissionCollectionMethod =
  (typeof commissionCollectionMethodEnum.enumValues)[number];

export const commissionStatusEnum = pgEnum("commission_status", [
  "unbilled",
  "invoiced",
  "settled",
  "waived",
]);

export type CommissionStatus = (typeof commissionStatusEnum.enumValues)[number];

export const venuePayoutStatusEnum = pgEnum("venue_payout_status", [
  "pending_payout",
  "processing",
  "paid",
  "settled_at_gateway",
  "cancelled",
]);

export type VenuePayoutStatus = (typeof venuePayoutStatusEnum.enumValues)[number];

export const partnerTypeEnum = pgEnum("partner_type", ["venue", "vendor"]);

export type PartnerType = (typeof partnerTypeEnum.enumValues)[number];

export const subscriptionStatusEnum = pgEnum("subscription_status", [
  "onboarding_grace",
  "active",
  "past_due",
  "suspended",
]);

export type SubscriptionStatus = (typeof subscriptionStatusEnum.enumValues)[number];

export const feeStatementStatusEnum = pgEnum("fee_statement_status", [
  "open",
  "paid",
  "overdue",
  "waived",
]);

export type FeeStatementStatus = (typeof feeStatementStatusEnum.enumValues)[number];

// Phase 8/C: Shared Boost Status Enum (used on both vendors and venues)
export const vendorBoostStatusEnum = pgEnum("vendor_boost_status", [
  "standard",
  "boosted",
]);

export type VendorBoostStatus = (typeof vendorBoostStatusEnum.enumValues)[number];

// Phase 3: Venues table — owned by venue_manager / hospitality group, or platform-managed via concierge
export const venues = pgTable(
  "venues",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    managerId: uuid("manager_id").references(() => accounts.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    area: text("area").notNull(),
    type: text("type").notNull(),
    description: text("description"),
    contactPhone: text("contact_phone"),
    contactEmail: text("contact_email"),
    policies: text("policies"),
    amenities: jsonb("amenities").$type<string[]>().default([]),
    photos: jsonb("photos").$type<string[]>().default([]),
    managementMode: venueManagementModeEnum("management_mode").notNull().default("co_managed"),
    listingStatus: venueListingStatusEnum("listing_status").notNull().default("published"),
    startingPriceEtb: integer("starting_price_etb").notNull().default(0),
    depositType: venueDepositTypeEnum("deposit_type").notNull().default("percentage"),
    depositValue: integer("deposit_value").notNull().default(25),
    settlementMode: settlementModeEnum("settlement_mode"),
    commissionTypeOverride: commissionTypeEnum("commission_type_override"),
    commissionValueOverride: integer("commission_value_override"),
    minPriceFloorPctOverride: integer("min_price_floor_pct_override"),
    verified: boolean("verified").notNull().default(false),
    boostStatus: vendorBoostStatusEnum("boost_status").notNull().default("standard"),
    boostScore: integer("boost_score").notNull().default(0),
    boostExpiresAt: timestamp("boost_expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("venues_listing_status_idx").on(table.listingStatus),
    index("venues_management_mode_idx").on(table.managementMode),
    index("venues_manager_id_idx").on(table.managerId),
    index("venues_status_area_type_idx").on(table.listingStatus, table.area, table.type),
  ]
);

export type Venue = typeof venues.$inferSelect;
export type NewVenue = typeof venues.$inferInsert;

// Phase 3.5: Venue Member Role enum
export const venueMemberRoleEnum = pgEnum("venue_member_role", [
  "owner",
  "manager",
  "receptionist",
]);

export type VenueMemberRole = (typeof venueMemberRoleEnum.enumValues)[number];

// Phase 3.5: Venue Members table — enables team/staff collaboration and decouples venue lifecycle from a single manager's phone
export const venueMembers = pgTable(
  "venue_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    role: venueMemberRoleEnum("role").notNull().default("manager"),
    title: text("title"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("venue_members_venue_account_unique_idx").on(table.venueId, table.accountId),
    index("venue_members_account_active_idx").on(table.accountId, table.isActive),
  ]
);

export type VenueMember = typeof venueMembers.$inferSelect;
export type NewVenueMember = typeof venueMembers.$inferInsert;

// Phase 3: Hall settings enum
export const hallSettingEnum = pgEnum("hall_setting", [
  "indoor",
  "covered-outdoor",
  "uncovered-outdoor",
]);

export type HallSetting = (typeof hallSettingEnum.enumValues)[number];

// Phase 3: Halls table — the bookable unit under a venue
export const halls = pgTable(
  "halls",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    capacity: integer("capacity").notNull(),
    setting: hallSettingEnum("setting").notNull().default("indoor"),
    notes: text("notes"),
    pricePerDayEtb: integer("price_per_day_etb").notNull().default(0),
    morningPriceEtb: integer("morning_price_etb"),
    eveningPriceEtb: integer("evening_price_etb"),
    photos: jsonb("photos").$type<string[]>().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("halls_venue_id_name_unique_idx").on(table.venueId, table.name),
  ]
);

export type Hall = typeof halls.$inferSelect;
export type NewHall = typeof halls.$inferInsert;

// Phase B: Venue Packages table — flat or per-guest packages under a venue (and optionally a specific hall)
export const venuePackages = pgTable(
  "venue_packages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "cascade" }),
    hallId: uuid("hall_id").references(() => halls.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    description: text("description"),
    pricingModel: packagePricingModelEnum("pricing_model").notNull().default("flat"),
    priceEtb: integer("price_etb").notNull(),
    minGuests: integer("min_guests"),
    maxGuests: integer("max_guests"),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("venue_packages_venue_active_idx").on(table.venueId, table.isActive, table.sortOrder),
  ]
);

export type VenuePackage = typeof venuePackages.$inferSelect;
export type NewVenuePackage = typeof venuePackages.$inferInsert;

// Phase 4: Slot Claim Enums
export const slotClaimTypeEnum = pgEnum("slot_claim_type", [
  "block",
  "booking",
]);

export type SlotClaimType = (typeof slotClaimTypeEnum.enumValues)[number];

export const slotClaimStatusEnum = pgEnum("slot_claim_status", [
  "active",
  "released",
]);

export type SlotClaimStatus = (typeof slotClaimStatusEnum.enumValues)[number];

// Phase 4: Slot claims table — holds time claims for halls (manual blocks and booking claims)
// Protected by Postgres GIST exclusion constraint: no two active claims on the same hall may overlap
export const slotClaims = pgTable(
  "slot_claims",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    hallId: uuid("hall_id")
      .notNull()
      .references(() => halls.id, { onDelete: "cascade" }),
    startTime: timestamp("start_time", { withTimezone: true }).notNull(),
    endTime: timestamp("end_time", { withTimezone: true }).notNull(),
    claimType: slotClaimTypeEnum("claim_type").notNull(),
    status: slotClaimStatusEnum("status").notNull().default("active"),
    reason: text("reason"),
    createdById: uuid("created_by_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    referenceId: uuid("reference_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("slot_claims_hall_status_idx").on(table.hallId, table.status),
    index("slot_claims_reference_id_idx").on(table.referenceId),
    index("slot_claims_hall_status_window_idx").on(
      table.hallId,
      table.status,
      table.startTime,
      table.endTime
    ),
  ]
);

export type SlotClaim = typeof slotClaims.$inferSelect;
export type NewSlotClaim = typeof slotClaims.$inferInsert;

// Phase 5: Booking Lifecycle Enums
export const bookingStatusEnum = pgEnum("booking_status", [
  "requested",
  "confirmed",
  "cancelled",
]);

export type BookingStatus = (typeof bookingStatusEnum.enumValues)[number];

// Phase 5: Bookings table — requests made by customers for a venue over a time range
export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    packageId: uuid("package_id").references(() => venuePackages.id, { onDelete: "set null" }),
    packageName: text("package_name"),
    unitPriceEtb: integer("unit_price_etb").notNull().default(0),
    subtotalEtb: integer("subtotal_etb").notNull().default(0),
    depositRequiredEtb: integer("deposit_required_etb").notNull().default(0),
    currency: text("currency").notNull().default("ETB"),
    settlementModeSnapshot: settlementModeEnum("settlement_mode_snapshot"),
    amountPaidEtb: integer("amount_paid_etb").notNull().default(0),
    agreedTotalEtb: integer("agreed_total_etb").notNull().default(0),
    commissionedAmountEtb: integer("commissioned_amount_etb").notNull().default(0),
    holdStage: text("hold_stage").notNull().default("requested"),
    holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
    checkoutHoldExpiresAt: timestamp("checkout_hold_expires_at", { withTimezone: true }),
    checkoutHoldRenewals: integer("checkout_hold_renewals").notNull().default(0),
    verificationEscalatesAt: timestamp("verification_escalates_at", { withTimezone: true }),
    verificationEscalatedAt: timestamp("verification_escalated_at", { withTimezone: true }),
    paymentIssueFlag: text("payment_issue_flag"),
    cancelledLate: boolean("cancelled_late").notNull().default(false),
    depositRetainedEtb: integer("deposit_retained_etb").notNull().default(0),
    inquiryConversationId: uuid("inquiry_conversation_id").references(
      () => inquiryConversations.id,
      { onDelete: "set null" }
    ),
    status: bookingStatusEnum("status").notNull().default("requested"),
    startTime: timestamp("start_time", { withTimezone: true }).notNull(),
    endTime: timestamp("end_time", { withTimezone: true }).notNull(),
    guestCount: integer("guest_count").notNull().default(0),
    notes: text("notes"),
    cancellationReason: text("cancellation_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("bookings_venue_created_idx").on(table.venueId, table.createdAt),
    index("bookings_customer_created_idx").on(table.customerId, table.createdAt),
    index("bookings_inquiry_conv_idx").on(table.inquiryConversationId),
    index("bookings_venue_status_start_idx").on(table.venueId, table.status, table.startTime),
    index("bookings_venue_customer_created_idx").on(
      table.venueId,
      table.customerId,
      table.createdAt
    ),
  ]
);

export type Booking = typeof bookings.$inferSelect;
export type NewBooking = typeof bookings.$inferInsert;

// Phase 5: Booking Halls junction table — atomic association between bookings and halls
export const bookingHalls = pgTable(
  "booking_halls",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    hallId: uuid("hall_id")
      .notNull()
      .references(() => halls.id, { onDelete: "cascade" }),
    slotClaimId: uuid("slot_claim_id")
      .notNull()
      .references(() => slotClaims.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("booking_halls_booking_id_hall_id_unique_idx").on(
      table.bookingId,
      table.hallId
    ),
  ]
);

export type BookingHall = typeof bookingHalls.$inferSelect;
export type NewBookingHall = typeof bookingHalls.$inferInsert;

// Phase 6: Venue Inquiry Conversations — pre-booking communication channel
export const inquiryConversations = pgTable(
  "inquiry_conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    managerId: uuid("manager_id").references(() => accounts.id, { onDelete: "set null" }),
    subject: text("subject"),
    eventDate: text("event_date"),
    eventStartTime: text("event_start_time"),
    eventEndTime: text("event_end_time"),
    guestCount: integer("guest_count").notNull().default(0),
    bookingDecision: text("booking_decision").notNull().default("pending"),
    declineReason: text("decline_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("inquiry_conv_venue_updated_idx").on(table.venueId, table.updatedAt),
    index("inquiry_conv_customer_updated_idx").on(table.customerId, table.updatedAt),
  ]
);

export type InquiryConversation = typeof inquiryConversations.$inferSelect;
export type NewInquiryConversation = typeof inquiryConversations.$inferInsert;

// Phase 6: Inquiry Messages — ordered message thread within a conversation
export const inquiryMessages = pgTable(
  "inquiry_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => inquiryConversations.id, { onDelete: "cascade" }),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    attachmentUrl: text("attachment_url"),
    quotedTotalEtb: integer("quoted_total_etb"),
    quotedDepositEtb: integer("quoted_deposit_etb"),
    moderationFlagged: boolean("moderation_flagged").notNull().default(false),
    moderationWarningCode: text("moderation_warning_code"),
    isAutoReply: boolean("is_auto_reply").notNull().default(false),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("inquiry_msg_conv_created_idx").on(table.conversationId, table.createdAt),
    index("inquiry_msg_conv_unread_idx").on(table.conversationId).where(sql`${table.readAt} is null`),
  ]
);

export type InquiryMessage = typeof inquiryMessages.$inferSelect;
export type NewInquiryMessage = typeof inquiryMessages.$inferInsert;

// Phase 7: Append-Only Immutable Audit Log
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorId: uuid("actor_id").references(() => accounts.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    metadata: jsonb("metadata").$type<Record<string, any>>().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("audit_logs_target_created_idx").on(table.targetType, table.createdAt),
    index("audit_logs_actor_created_idx").on(table.actorId, table.createdAt),
  ]
);

export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;

// Phase 7: Support Ticket Status Enum
export const supportTicketStatusEnum = pgEnum("support_ticket_status", [
  "open",
  "in_progress",
  "resolved",
]);

export type SupportTicketStatus = (typeof supportTicketStatusEnum.enumValues)[number];

// Phase 7: Support Tickets
export const supportTickets = pgTable(
  "support_tickets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    authorId: uuid("author_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    subject: text("subject").notNull(),
    message: text("message").notNull(),
    status: supportTicketStatusEnum("status").notNull().default("open"),
    adminNotes: text("admin_notes"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("support_tickets_status_created_idx").on(table.status, table.createdAt),
    index("support_tickets_author_created_idx").on(table.authorId, table.createdAt),
  ]
);

export type SupportTicket = typeof supportTickets.$inferSelect;
export type NewSupportTicket = typeof supportTickets.$inferInsert;

export const vendorStatusEnum = pgEnum("vendor_status", [
  "pending",
  "active",
  "suspended",
]);

export type VendorStatus = (typeof vendorStatusEnum.enumValues)[number];

export const vendorApplicationStatusEnum = pgEnum("vendor_application_status", [
  "pending",
  "needs_changes",
  "approved",
  "rejected",
]);

export type VendorApplicationStatus = (typeof vendorApplicationStatusEnum.enumValues)[number];

export const vendorInquiryStatusEnum = pgEnum("vendor_inquiry_status", [
  "new",
  "responded",
  "confirmed",
  "declined",
]);

export type VendorInquiryStatus = (typeof vendorInquiryStatusEnum.enumValues)[number];

// Phase 8: Vendors Table (Strictly Isolated from Booking/Venue Core)
export const vendors = pgTable(
  "vendors",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    category: text("category").notNull(),
    description: text("description"),
    priceRange: text("price_range"),
    startingPriceEtb: integer("starting_price_etb"),
    phone: text("phone"),
    email: text("email"),
    area: text("area"),
    services: jsonb("services").$type<string[]>().notNull().default([]),
    media: jsonb("media").$type<string[]>().notNull().default([]),
    videos: jsonb("videos").$type<string[]>().notNull().default([]),
    status: vendorStatusEnum("status").notNull().default("active"),
    applicationStatus: vendorApplicationStatusEnum("application_status")
      .notNull()
      .default("approved"),
    reviewNote: text("review_note"),
    verified: boolean("verified").notNull().default(false),
    commissionTypeOverride: commissionTypeEnum("commission_type_override"),
    commissionValueOverride: integer("commission_value_override"),
    minPriceFloorPctOverride: integer("min_price_floor_pct_override"),
    boostStatus: vendorBoostStatusEnum("boost_status").notNull().default("standard"),
    boostScore: integer("boost_score").notNull().default(0),
    boostExpiresAt: timestamp("boost_expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("vendors_owner_created_idx").on(table.ownerId, table.createdAt),
    index("vendors_public_listing_idx").on(
      table.status,
      table.applicationStatus,
      table.category,
      table.createdAt
    ),
    index("vendors_area_idx").on(table.area),
  ]
);

export type Vendor = typeof vendors.$inferSelect;
export type NewVendor = typeof vendors.$inferInsert;

// Phase C: Platform Settlement & Monetization Settings (Singleton id = 'default')
export const platformSettings = pgTable("platform_settings", {
  id: text("id").primaryKey().default("default"),
  defaultSettlementMode: settlementModeEnum("default_settlement_mode")
    .notNull()
    .default("direct_to_venue"),
  defaultCommissionType: commissionTypeEnum("default_commission_type")
    .notNull()
    .default("percentage"),
  defaultCommissionValue: integer("default_commission_value").notNull().default(3),
  defaultCommissionBasis: commissionBasisEnum("default_commission_basis")
    .notNull()
    .default("subtotal"),
  annualVenueSubscriptionEtb: integer("annual_venue_subscription_etb").notNull().default(12000),
  annualVendorSubscriptionEtb: integer("annual_vendor_subscription_etb").notNull().default(6000),
  premiumBoostPriceEtb: integer("premium_boost_price_etb").notNull().default(2500),
  premiumBoostDurationDays: integer("premium_boost_duration_days").notNull().default(30),
  initialVenueCreditEtb: integer("initial_venue_credit_etb").notNull().default(10000),
  initialVendorCreditEtb: integer("initial_vendor_credit_etb").notNull().default(10000),
  relistingFloorEtb: integer("relisting_floor_etb").notNull().default(3000),
  lowCreditThresholdEtb: integer("low_credit_threshold_etb").notNull().default(2500),
  minCreditTopupEtb: integer("min_credit_topup_etb").notNull().default(1000),
  venueMinPriceFloorPct: integer("venue_min_price_floor_pct").notNull().default(80),
  vendorMinPriceFloorPct: integer("vendor_min_price_floor_pct").notNull().default(70),
  checkoutHoldMinutes: integer("checkout_hold_minutes").notNull().default(30),
  paymentVerificationSlaHours: integer("payment_verification_sla_hours").notNull().default(24),
  onboardingGraceDays: integer("onboarding_grace_days").notNull().default(120),
  platformTelebirrMerchantCode: text("platform_telebirr_merchant_code")
    .notNull()
    .default("YABOTA-MERCHANT"),
  platformTelebirrPhone: text("platform_telebirr_phone")
    .notNull()
    .default("+251911000000"),
  platformCbeAccountNumber: text("platform_cbe_account_number")
    .notNull()
    .default("1000000000000"),
  platformCbeAccountHolder: text("platform_cbe_account_holder")
    .notNull()
    .default("Yabota Events PLC"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type PlatformSettings = typeof platformSettings.$inferSelect;
export type NewPlatformSettings = typeof platformSettings.$inferInsert;

// Phase C: Legacy Venue Payout Accounts (Retained for backwards migration compatibility)
export const venuePayoutAccounts = pgTable(
  "venue_payout_accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "cascade" }),
    provider: payoutAccountProviderEnum("provider").notNull(),
    accountHolderName: text("account_holder_name").notNull(),
    accountNumber: text("account_number").notNull(),
    merchantCode: text("merchant_code"),
    gatewayProvider: text("gateway_provider"),
    gatewaySubaccountId: text("gateway_subaccount_id"),
    isPrimary: boolean("is_primary").notNull().default(true),
    verified: boolean("verified").notNull().default(false),
    verifiedById: uuid("verified_by_id").references(() => accounts.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("venue_payout_accounts_venue_primary_idx").on(table.venueId, table.isPrimary)]
);

export type VenuePayoutAccount = typeof venuePayoutAccounts.$inferSelect;
export type NewVenuePayoutAccount = typeof venuePayoutAccounts.$inferInsert;

// Polymorphic Partner Receiving Accounts (Venues & Vendors; NO FK referencing vendors)
export const partnerReceivingAccounts = pgTable(
  "partner_receiving_accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    partnerType: partnerTypeEnum("partner_type").notNull(),
    partnerId: uuid("partner_id").notNull(),
    provider: payoutAccountProviderEnum("provider").notNull(),
    bankName: text("bank_name"),
    accountHolderName: text("account_holder_name").notNull(),
    accountNumber: text("account_number").notNull(),
    isPrimary: boolean("is_primary").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("partner_receiving_accounts_partner_active_idx").on(
      table.partnerType,
      table.partnerId,
      table.isActive
    ),
  ]
);

export type PartnerReceivingAccount = typeof partnerReceivingAccounts.$inferSelect;
export type NewPartnerReceivingAccount = typeof partnerReceivingAccounts.$inferInsert;

// Vendor Inquiries — customer inquiries & deal threads with event service vendors
export const vendorInquiries = pgTable(
  "vendor_inquiries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    vendorId: uuid("vendor_id")
      .notNull()
      .references(() => vendors.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    eventDate: text("event_date"),
    detail: text("detail").notNull(),
    status: vendorInquiryStatusEnum("status").notNull().default("new"),
    response: text("response"),
    quotedTotalEtb: integer("quoted_total_etb"),
    quotedDepositEtb: integer("quoted_deposit_etb"),
    agreedTotalEtb: integer("agreed_total_etb").notNull().default(0),
    amountPaidEtb: integer("amount_paid_etb").notNull().default(0),
    commissionedAmountEtb: integer("commissioned_amount_etb").notNull().default(0),
    checkoutHoldExpiresAt: timestamp("checkout_hold_expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("vendor_inquiries_vendor_created_idx").on(table.vendorId, table.createdAt),
    index("vendor_inquiries_customer_created_idx").on(table.customerId, table.createdAt),
    index("vendor_inquiries_vendor_updated_idx").on(table.vendorId, table.updatedAt),
    index("vendor_inquiries_customer_updated_idx").on(table.customerId, table.updatedAt),
  ]
);

export type VendorInquiry = typeof vendorInquiries.$inferSelect;
export type NewVendorInquiry = typeof vendorInquiries.$inferInsert;

// Vendor Inquiry Messages — multi-message chat threads for vendors
export const vendorInquiryMessages = pgTable(
  "vendor_inquiry_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    inquiryId: uuid("inquiry_id")
      .notNull()
      .references(() => vendorInquiries.id, { onDelete: "cascade" }),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    attachmentUrl: text("attachment_url"),
    quotedTotalEtb: integer("quoted_total_etb"),
    quotedDepositEtb: integer("quoted_deposit_etb"),
    moderationFlagged: boolean("moderation_flagged").notNull().default(false),
    moderationWarningCode: text("moderation_warning_code"),
    isAutoReply: boolean("is_auto_reply").notNull().default(false),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("vendor_inquiry_msg_inquiry_created_idx").on(table.inquiryId, table.createdAt),
    index("vendor_inquiry_msg_unread_idx").on(table.inquiryId).where(sql`${table.readAt} is null`),
  ]
);

export type VendorInquiryMessage = typeof vendorInquiryMessages.$inferSelect;
export type NewVendorInquiryMessage = typeof vendorInquiryMessages.$inferInsert;

// Phase C: Payment Transactions (Polymorphic partnerId avoids any FK referencing vendors)
export const paymentTransactions = pgTable(
  "payment_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    payerAccountId: uuid("payer_account_id").references(() => accounts.id, { onDelete: "set null" }),
    bookingId: uuid("booking_id").references(() => bookings.id, { onDelete: "set null" }),
    vendorInquiryId: uuid("vendor_inquiry_id").references(() => vendorInquiries.id, {
      onDelete: "set null",
    }),
    venueId: uuid("venue_id").references(() => venues.id, { onDelete: "set null" }),
    partnerType: partnerTypeEnum("partner_type"),
    partnerId: uuid("partner_id"),
    receivingAccountId: uuid("receiving_account_id").references(
      () => partnerReceivingAccounts.id,
      { onDelete: "set null" }
    ),
    receivingAccountSnapshot: jsonb("receiving_account_snapshot").$type<Record<string, any>>(),
    purpose: paymentPurposeEnum("purpose").notNull(),
    settlementMode: settlementModeEnum("settlement_mode").notNull(),
    collector: paymentCollectorEnum("collector").notNull(),
    provider: paymentProviderEnum("provider").notNull(),
    agreedTotalEtb: integer("agreed_total_etb"),
    amountEtb: integer("amount_etb").notNull(),
    platformFeeEtb: integer("platform_fee_etb").notNull().default(0),
    netVenueAmountEtb: integer("net_venue_amount_etb").notNull().default(0),
    gatewaySubaccountId: text("gateway_subaccount_id"),
    targetReferenceId: uuid("target_reference_id"),
    referenceCode: text("reference_code").notNull(),
    providerTxnId: text("provider_txn_id").unique(),
    receiptImageUrl: text("receipt_image_url"),
    receiptNote: text("receipt_note"),
    rejectionReason: text("rejection_reason"),
    verificationDueAt: timestamp("verification_due_at", { withTimezone: true }),
    disputedAt: timestamp("disputed_at", { withTimezone: true }),
    disputeReason: text("dispute_reason"),
    opsOverrideReason: text("ops_override_reason"),
    status: paymentStatusEnum("status").notNull().default("pending_verification"),
    verifiedById: uuid("verified_by_id").references(() => accounts.id, { onDelete: "set null" }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    rawWebhookPayload: jsonb("raw_webhook_payload").$type<Record<string, any>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("payment_tx_booking_created_idx").on(table.bookingId, table.createdAt),
    index("payment_tx_venue_created_idx").on(table.venueId, table.createdAt),
    index("payment_tx_status_created_idx").on(table.status, table.createdAt),
    index("payment_tx_vendor_inquiry_created_idx").on(table.vendorInquiryId, table.createdAt),
    index("payment_tx_payer_created_idx").on(table.payerAccountId, table.createdAt),
    index("payment_tx_partner_created_idx").on(
      table.partnerType,
      table.partnerId,
      table.createdAt
    ),
  ]
);

export type PaymentTransaction = typeof paymentTransactions.$inferSelect;
export type NewPaymentTransaction = typeof paymentTransactions.$inferInsert;

// Phase C: Commission Ledger (Tracks platform commission across all 3 settlement modes)
export const commissionLedger = pgTable(
  "commission_ledger",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "cascade" }),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    paymentTransactionId: uuid("payment_transaction_id").references(() => paymentTransactions.id, {
      onDelete: "set null",
    }),
    grossBaseEtb: integer("gross_base_etb").notNull(),
    commissionType: commissionTypeEnum("commission_type").notNull(),
    commissionValue: integer("commission_value").notNull(),
    commissionEtb: integer("commission_etb").notNull(),
    collectionMethod: commissionCollectionMethodEnum("collection_method").notNull(),
    status: commissionStatusEnum("status").notNull().default("unbilled"),
    statementId: uuid("statement_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("commission_ledger_venue_status_idx").on(table.venueId, table.status),
    index("commission_ledger_booking_idx").on(table.bookingId),
  ]
);

export type CommissionLedgerRow = typeof commissionLedger.$inferSelect;
export type NewCommissionLedgerRow = typeof commissionLedger.$inferInsert;

// Phase C: Venue Payouts Queue (Disbursements for platform_collected & gateway_split audit trail)
export const venuePayouts = pgTable(
  "venue_payouts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "cascade" }),
    bookingId: uuid("booking_id").references(() => bookings.id, { onDelete: "set null" }),
    paymentTransactionId: uuid("payment_transaction_id")
      .references(() => paymentTransactions.id, { onDelete: "set null" })
      .unique(),
    payoutAccountId: uuid("payout_account_id").references(() => venuePayoutAccounts.id, {
      onDelete: "set null",
    }),
    grossCollectedEtb: integer("gross_collected_etb").notNull(),
    commissionWithheldEtb: integer("commission_withheld_etb").notNull(),
    netPayoutEtb: integer("net_payout_etb").notNull(),
    status: venuePayoutStatusEnum("status").notNull().default("pending_payout"),
    transferProvider: text("transfer_provider"),
    transferReference: text("transfer_reference"),
    disbursedById: uuid("disbursed_by_id").references(() => accounts.id, { onDelete: "set null" }),
    disbursedAt: timestamp("disbursed_at", { withTimezone: true }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("venue_payouts_venue_status_idx").on(table.venueId, table.status),
    index("venue_payouts_status_created_idx").on(table.status, table.createdAt),
  ]
);

export type VenuePayout = typeof venuePayouts.$inferSelect;
export type NewVenuePayout = typeof venuePayouts.$inferInsert;

// Phase C: Fee Statements (Periodic invoicing for direct_to_venue commissions & vendor fees; NO FK to vendors)
export const feeStatements = pgTable(
  "fee_statements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    partnerType: partnerTypeEnum("partner_type").notNull(),
    partnerId: uuid("partner_id").notNull(),
    periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
    periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
    totalAmountEtb: integer("total_amount_etb").notNull(),
    paidAmountEtb: integer("paid_amount_etb").notNull().default(0),
    status: feeStatementStatusEnum("status").notNull().default("open"),
    paymentTransactionId: uuid("payment_transaction_id").references(() => paymentTransactions.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("fee_statements_partner_status_idx").on(table.partnerType, table.partnerId, table.status),
  ]
);

export type FeeStatementRow = typeof feeStatements.$inferSelect;
export type NewFeeStatementRow = typeof feeStatements.$inferInsert;

// Phase C: Partner Annual Subscriptions (NO FK to vendors)
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    partnerType: partnerTypeEnum("partner_type").notNull(),
    partnerId: uuid("partner_id").notNull(),
    status: subscriptionStatusEnum("status").notNull().default("onboarding_grace"),
    annualFeeEtb: integer("annual_fee_etb").notNull(),
    currentPeriodStart: timestamp("current_period_start", { withTimezone: true })
      .notNull()
      .defaultNow(),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }).notNull(),
    lastPaymentTransactionId: uuid("last_payment_transaction_id").references(
      () => paymentTransactions.id,
      { onDelete: "set null" }
    ),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("subscriptions_partner_unique_idx").on(table.partnerType, table.partnerId),
  ]
);

export type Subscription = typeof subscriptions.$inferSelect;
export type NewSubscription = typeof subscriptions.$inferInsert;

// Category Monetization Configs — per-category commission rate and min price floor
export const categoryMonetizationConfigs = pgTable(
  "category_monetization_configs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    partnerType: partnerTypeEnum("partner_type").notNull(),
    category: text("category").notNull(),
    commissionType: commissionTypeEnum("commission_type").notNull().default("percentage"),
    commissionValue: integer("commission_value").notNull().default(3),
    minPriceFloorPct: integer("min_price_floor_pct").notNull().default(70),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("category_monetization_configs_partner_cat_idx").on(
      table.partnerType,
      table.category
    ),
  ]
);

export type CategoryMonetizationConfig = typeof categoryMonetizationConfigs.$inferSelect;
export type NewCategoryMonetizationConfig = typeof categoryMonetizationConfigs.$inferInsert;

// Prepaid Partner Credit Wallets (Polymorphic partnerId; NO FK referencing vendors)
export const partnerCreditWallets = pgTable(
  "partner_credit_wallets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    partnerType: partnerTypeEnum("partner_type").notNull(),
    partnerId: uuid("partner_id").notNull(),
    balanceEtb: integer("balance_etb").notNull().default(0),
    promoGrantedEtb: integer("promo_granted_etb").notNull().default(0),
    totalTopupEtb: integer("total_topup_etb").notNull().default(0),
    totalCommissionDeductedEtb: integer("total_commission_deducted_etb").notNull().default(0),
    isCreditListed: boolean("is_credit_listed").notNull().default(true),
    lowCreditAlertedAt: timestamp("low_credit_alerted_at", { withTimezone: true }),
    delistedAlertedAt: timestamp("delisted_alerted_at", { withTimezone: true }),
    lastWorkerCallAt: timestamp("last_worker_call_at", { withTimezone: true }),
    lastWorkerCallById: uuid("last_worker_call_by_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    workerCallNotes: text("worker_call_notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("partner_credit_wallets_partner_unique_idx").on(
      table.partnerType,
      table.partnerId
    ),
  ]
);

export type PartnerCreditWallet = typeof partnerCreditWallets.$inferSelect;
export type NewPartnerCreditWallet = typeof partnerCreditWallets.$inferInsert;

// Append-only Credit Ledger (NO FK referencing vendors)
export const partnerCreditLedger = pgTable(
  "partner_credit_ledger",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    walletId: uuid("wallet_id")
      .notNull()
      .references(() => partnerCreditWallets.id, { onDelete: "cascade" }),
    partnerType: partnerTypeEnum("partner_type").notNull(),
    partnerId: uuid("partner_id").notNull(),
    entryType: creditLedgerEntryTypeEnum("entry_type").notNull(),
    amountEtb: integer("amount_etb").notNull(),
    balanceAfterEtb: integer("balance_after_etb").notNull(),
    grossBaseEtb: integer("gross_base_etb"),
    commissionRateValue: integer("commission_rate_value"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    referenceType: text("reference_type"),
    referenceId: uuid("reference_id"),
    paymentTransactionId: uuid("payment_transaction_id").references(() => paymentTransactions.id, {
      onDelete: "set null",
    }),
    actorId: uuid("actor_id").references(() => accounts.id, { onDelete: "set null" }),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("partner_credit_ledger_wallet_created_idx").on(table.walletId, table.createdAt)]
);

export type PartnerCreditLedgerRow = typeof partnerCreditLedger.$inferSelect;
export type NewPartnerCreditLedgerRow = typeof partnerCreditLedger.$inferInsert;

// Anti-Leakage Chat Moderation Rules (Managed by super_admin)
export const chatModerationRules = pgTable(
  "chat_moderation_rules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    ruleType: moderationRuleTypeEnum("rule_type").notNull(),
    pattern: text("pattern").notNull(),
    action: moderationRuleActionEnum("action").notNull().default("warn_and_flag"),
    description: text("description"),
    isActive: boolean("is_active").notNull().default(true),
    createdById: uuid("created_by_id").references(() => accounts.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("chat_moderation_rules_active_type_idx").on(table.isActive, table.ruleType)]
);

export type ChatModerationRule = typeof chatModerationRules.$inferSelect;
export type NewChatModerationRule = typeof chatModerationRules.$inferInsert;

// Anti-Leakage Chat Moderation Flags (NO FK referencing vendors)
export const chatModerationFlags = pgTable(
  "chat_moderation_flags",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    threadType: text("thread_type").notNull(),
    threadId: uuid("thread_id").notNull(),
    messageId: uuid("message_id").notNull(),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    senderRole: text("sender_role").notNull(),
    partnerType: partnerTypeEnum("partner_type").notNull(),
    partnerId: uuid("partner_id").notNull(),
    matchedReasons: jsonb("matched_reasons").$type<string[]>().notNull().default([]),
    matchedRuleIds: jsonb("matched_rule_ids").$type<string[]>().notNull().default([]),
    messagePreview: text("message_preview").notNull(),
    status: text("status").notNull().default("open"),
    reviewedById: uuid("reviewed_by_id").references(() => accounts.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewNote: text("review_note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("chat_moderation_flags_status_created_idx").on(table.status, table.createdAt),
    index("chat_moderation_flags_thread_idx").on(table.threadType, table.threadId),
  ]
);

export type ChatModerationFlag = typeof chatModerationFlags.$inferSelect;
export type NewChatModerationFlag = typeof chatModerationFlags.$inferInsert;

// Saved Venues — persisted favorites per account
export const savedVenues = pgTable(
  "saved_venues",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("saved_venues_account_venue_idx").on(table.accountId, table.venueId),
  ]
);

export type SavedVenue = typeof savedVenues.$inferSelect;
export type NewSavedVenue = typeof savedVenues.$inferInsert;

// Saved Vendors — persisted favorites per account
export const savedVendors = pgTable(
  "saved_vendors",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    vendorId: uuid("vendor_id")
      .notNull()
      .references(() => vendors.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("saved_vendors_account_vendor_idx").on(table.accountId, table.vendorId),
  ]
);

export type SavedVendor = typeof savedVendors.$inferSelect;
export type NewSavedVendor = typeof savedVendors.$inferInsert;

// Notifications — persisted per-account event inbox
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    href: text("href"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("notifications_account_created_idx").on(table.accountId, table.createdAt)]
);

export type NotificationRow = typeof notifications.$inferSelect;
export type NewNotificationRow = typeof notifications.$inferInsert;

// Polymorphic Partner Chat FAQs (Venues & Vendors; NO FK referencing vendors)
export const partnerFaqs = pgTable(
  "partner_faqs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    partnerType: partnerTypeEnum("partner_type").notNull(),
    partnerId: uuid("partner_id").notNull(),
    question: text("question").notNull(),
    answer: text("answer").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdById: uuid("created_by_id").references(() => accounts.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("partner_faqs_partner_active_order_idx").on(
      table.partnerType,
      table.partnerId,
      table.isActive,
      table.sortOrder
    ),
  ]
);

export type PartnerFaq = typeof partnerFaqs.$inferSelect;
export type NewPartnerFaq = typeof partnerFaqs.$inferInsert;

export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(1),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("rate_limits_expires_at_idx").on(table.expiresAt)]
);
