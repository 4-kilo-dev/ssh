/**
 * Drizzle schema — single source of truth for the database structure.
 *
 * Phase 0: healthCheck table for pipeline verification.
 * Phase 1: accounts and credentials tables with identity-vs-credential separation.
 */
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
  telegramId: text("telegram_id").unique(),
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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("venues_listing_status_idx").on(table.listingStatus),
    index("venues_management_mode_idx").on(table.managementMode),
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
  (table) => [index("slot_claims_hall_status_idx").on(table.hallId, table.status)]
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
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("inquiry_msg_conv_created_idx").on(table.conversationId, table.createdAt)]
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

// Phase 8: Vendor Boost Status Enum
export const vendorBoostStatusEnum = pgEnum("vendor_boost_status", [
  "standard",
  "boosted",
]);

export type VendorBoostStatus = (typeof vendorBoostStatusEnum.enumValues)[number];

// Phase 8: Vendors Table (Strictly Isolated from Booking/Venue Core)
export const vendors = pgTable("vendors", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  category: text("category").notNull(),
  description: text("description"),
  priceRange: text("price_range"),
  phone: text("phone"),
  email: text("email"),
  area: text("area"),
  verified: boolean("verified").notNull().default(false),
  boostStatus: vendorBoostStatusEnum("boost_status").notNull().default("standard"),
  boostScore: integer("boost_score").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Vendor = typeof vendors.$inferSelect;
export type NewVendor = typeof vendors.$inferInsert;
