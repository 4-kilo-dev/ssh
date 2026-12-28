"use client";

import { createContext, useContext, useCallback, useEffect, useMemo, useState } from "react";
import { initialMockState, mockAdminStaff, vendorCategories, type AdminStaff, type AdminStaffRole, type Booking, type BookingStatus, type Customer, type FeeStatement, type Inquiry, type InquiryStatus, type Payment, type PaymentStatus, type Venue, type Vendor } from "./mock-data";
import { extractAmenityTags } from "./venue-filters-v2";
import type { Locale } from "./i18n";

type DemoRole = "customer" | "vendor" | "admin";
type StaffRole = AdminStaffRole;
export type AuditRecord = { id: string; at: string; actor: string; action: string; details: string };
export type DemoData = {
  bookings: Booking[]; inquiries: Inquiry[]; payments: Payment[]; fees: FeeStatement[]; savedVendors: string[]; savedVenues: string[];
  venues: Venue[]; vendors: Vendor[]; customers: Customer[]; staffAccounts: AdminStaff[]; auditLog: AuditRecord[]; categories: string[];
  commissionMode: "percentage" | "fixed"; commissionValue: number; venueCommissionOverrides: Record<string, number>;
  leadFeesByCategory: Record<string, number>; staticContent: Record<string, string>; notificationPreferences: Record<string, boolean>;
  locale: Locale; role: DemoRole; staffRole: StaffRole; previewVendorId: string; paymentOutcome: "success" | "failure" | "pending";
  contactVenueAfterDeposit: boolean; contactVendorAfterAcceptance: boolean;
  feeTiming: "inquiry sent" | "vendor confirms" | "admin confirms";
  catalogReady: boolean;
};

type DemoContextValue = DemoData & {
  setRole: (role: DemoRole) => void; setStaffRole: (role: StaffRole) => void; setLocale: (locale: Locale) => void; setPreviewVendorId: (vendorId: string) => void;
  setPaymentOutcome: (value: DemoData["paymentOutcome"]) => void; setFeeTiming: (value: DemoData["feeTiming"]) => void;
  setContactRules: (venue: boolean, vendor: boolean) => void;
  createBooking: (input: Omit<Booking, "id" | "status" | "createdAt" | "source"> & { id?: string; source?: Booking["source"] }) => Booking;
  updateBooking: (booking: Booking) => void;
  setBookingStatus: (id: string, status: BookingStatus) => void; rescheduleBooking: (id: string, date: string) => void;
  createInquiry: (input: Omit<Inquiry, "id" | "status">) => Inquiry; setInquiryStatus: (id: string, status: InquiryStatus, response?: string, actor?: "vendor" | "admin") => void;
  toggleSaved: (vendorId: string) => void; toggleSavedVenue: (venueId: string) => void;
  setSavedState: (input: { venues: string[]; vendors: string[] }) => void;
  recordRefund: (paymentId: string) => void;
  saveVenue: (venue: Venue) => void; saveVendor: (vendor: Vendor) => void; removeVendor: (vendorId: string) => void; saveCustomer: (customer: Customer) => void;
  saveStaffAccount: (account: AdminStaff) => void; setFeeRecord: (id: string, status: FeeStatement["status"], amount?: number) => void;
  saveRevenueModel: (mode: DemoData["commissionMode"], value: number, overrides: Record<string, number>, leadFees: Record<string, number>) => void;
  saveCategories: (categories: string[]) => void; saveStaticContent: (content: Record<string, string>) => void;
  saveNotificationPreferences: (preferences: Record<string, boolean>) => void; addAuditRecord: (action: string, details: string) => void;
  isDateHeld: (venueId: string, date: string, exceptId?: string) => boolean;
  conflictsFor: (booking: Booking) => Booking[];
  hydrateCatalogFromServer: (input: { venues: Array<any>; vendors: Array<any> }) => void;
  hydrateFromServer: (input: { account: { id: string; name: string; phone?: string | null; telegramId?: string | null }; venues: Array<any>; vendors?: Array<any>; bookings: Array<any> }) => void;
};

const defaults: DemoData = {
  bookings: initialMockState.bookings, inquiries: initialMockState.inquiries, payments: initialMockState.payments,
  venues: initialMockState.venues, vendors: initialMockState.vendors, customers: initialMockState.customers, staffAccounts: mockAdminStaff, auditLog: [], categories: [...vendorCategories],
  commissionMode: "percentage", commissionValue: 10, venueCommissionOverrides: {}, leadFeesByCategory: Object.fromEntries(vendorCategories.map((category) => [category, 1000])),
  staticContent: {
    faq_en: "Frequently asked questions for Addis Gathering.",
    faq_am: "ተደጋጋሚ ጥያቄዎች።",
    terms_en: "Addis Gathering connects event hosts in Addis Ababa with verified venues and event service vendors. Confirmed reservations and deposit rules follow each venue's published terms.",
    terms_am: "አዲስ ጋዘሪንግ በአዲስ አበባ ውስጥ የዝግጅት ቦታዎችን እና አገልግሎት ሰጪዎችን ያገናኛል።",
    privacy_en: "Addis Gathering stores only the account, booking, and inquiry details required to operate your event reservations and vendor communications.",
    privacy_am: "አዲስ ጋዘሪንግ የመለያ፣ የቦታ ማስያዝ እና የመልዕክት መረጃዎን ለአገልግሎቱ ብቻ ይጠቀማል።",
  },
  notificationPreferences: { booking: true, inquiry: true, payment: true, vendor: true },
  fees: initialMockState.fees, savedVendors: initialMockState.savedVendors, savedVenues: [], locale: "en", role: "customer", previewVendorId: "",
  staffRole: "Super Admin", paymentOutcome: "success", contactVenueAfterDeposit: true,
  contactVendorAfterAcceptance: true, feeTiming: "vendor confirms",
  catalogReady: false,
};
const Context = createContext<DemoContextValue | null>(null);
const legacyStorageKey = "addis-venue-live-v1";
const localeStorageKey = "addis-gathering-locale";

function mapServerVenue(venue: any): Venue {
  const rawCapacity = Number(venue.maxCapacity ?? venue.capacity);
  const rawPrice = Number(venue.minPriceEtb ?? venue.startingPriceEtb ?? venue.price);
  const capacity = Number.isFinite(rawCapacity) && rawCapacity > 0 ? rawCapacity : 0;
  const price = Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : 0;
  const packages = Array.isArray(venue.packages)
    ? venue.packages.map((pkg: any) => ({
        id: pkg.id,
        hallId: pkg.hallId ?? null,
        name: pkg.name,
        price: Number(pkg.priceEtb ?? pkg.price ?? 0),
        description:
          pkg.description ||
          (pkg.pricingModel === "per_guest" ? "Per guest event package" : "Full venue package"),
        pricingModel: pkg.pricingModel === "per_guest" ? ("per_guest" as const) : ("flat" as const),
        minGuests: pkg.minGuests ?? null,
        maxGuests: pkg.maxGuests ?? null,
      }))
    : [];

  const validSettings = new Set(["indoor", "covered-outdoor", "uncovered-outdoor"]);
  const settings = Array.isArray(venue.settings)
    ? venue.settings.filter((s: unknown): s is "indoor" | "covered-outdoor" | "uncovered-outdoor" =>
        typeof s === "string" && validSettings.has(s)
      )
    : [];
  const primarySetting =
    typeof venue.setting === "string" && validSettings.has(venue.setting)
      ? (venue.setting as "indoor" | "covered-outdoor" | "uncovered-outdoor")
      : settings[0];
  const amenities = Array.isArray(venue.amenities) ? venue.amenities : [];
  const amenityTags = extractAmenityTags({
    amenities,
    amenityTags: Array.isArray(venue.amenityTags) ? venue.amenityTags : undefined,
  });

  const validPriceUnits = new Set(["day", "slot", "event", "guest"]);
  const priceUnit =
    typeof venue.priceUnit === "string" && validPriceUnits.has(venue.priceUnit)
      ? (venue.priceUnit as "day" | "slot" | "event" | "guest")
      : undefined;
  return {
    id: venue.id,
    name: venue.name,
    area: venue.area,
    type: venue.type,
    capacity,
    price,
    priceUnit,
    minPerGuestEtb:
      typeof venue.minPerGuestEtb === "number" && venue.minPerGuestEtb > 0
        ? venue.minPerGuestEtb
        : null,
    minPerGuestMinGuests:
      typeof venue.minPerGuestMinGuests === "number" && venue.minPerGuestMinGuests > 0
        ? venue.minPerGuestMinGuests
        : null,
    description: venue.description || "",
    amenities,
    amenityTags,
    packages,
    depositType: venue.depositType === "fixed" ? "fixed" : "percentage",
    depositValue: typeof venue.depositValue === "number" ? venue.depositValue : 25,
    verified: Boolean(venue.verified),
    boostStatus: venue.boostStatus ?? "standard",
    settlementMode: venue.settlementMode ?? null,
    rating: undefined,
    imageLabel: venue.name,
    photos: Array.isArray(venue.photos) ? venue.photos : [],
    contact: venue.contactPhone || venue.contactEmail || undefined,
    policies: venue.policies || undefined,
    setting: primarySetting,
    settings: settings.length > 0 ? settings : primarySetting ? [primarySetting] : undefined,
    hallCount: typeof venue.hallCount === "number" ? venue.hallCount : undefined,
    respondsWithin24h:
      typeof venue.respondsWithin24h === "boolean" ? venue.respondsWithin24h : undefined,
    popular: typeof venue.popular === "boolean" ? venue.popular : undefined,
    recommended: typeof venue.recommended === "boolean" ? venue.recommended : undefined,
    featured: typeof venue.featured === "boolean" ? venue.featured : undefined,
  };
}

function mapServerVendor(vendor: any): Vendor {
  const parsedRange = Number.parseInt(vendor.priceRange?.replace(/[^0-9]/g, "") || "0", 10);
  const startingPrice =
    typeof vendor.startingPriceEtb === "number" && vendor.startingPriceEtb > 0
      ? vendor.startingPriceEtb
      : Number.isFinite(parsedRange) && parsedRange > 0
      ? parsedRange
      : 0;
  return {
    id: vendor.id,
    name: vendor.name,
    category: vendor.category,
    area: vendor.area || "Addis Ababa",
    startingPrice,
    services:
      Array.isArray(vendor.services) && vendor.services.length > 0
        ? vendor.services
        : [vendor.category],
    status:
      vendor.status === "pending"
        ? "Pending"
        : vendor.status === "suspended"
        ? "Suspended"
        : "Active",
    applicationStatus:
      vendor.applicationStatus === "needs_changes"
        ? "Needs changes"
        : vendor.applicationStatus === "rejected"
        ? "Rejected"
        : vendor.applicationStatus === "pending"
        ? "Pending"
        : "Approved",
    reviewNote: vendor.reviewNote ?? null,
    description: vendor.description || "",
    contact: vendor.phone || vendor.email || undefined,
    verified: Boolean(vendor.verified),
    boostStatus: vendor.boostStatus ?? "standard",
    media: Array.isArray(vendor.media) ? vendor.media : [],
    videos: Array.isArray(vendor.videos) ? vendor.videos : [],
  };
}

export function DemoProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<DemoData>(defaults);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      localStorage.removeItem(legacyStorageKey);
      const savedLocale = localStorage.getItem(localeStorageKey);
      if (savedLocale === "en" || savedLocale === "am") {
        setData((s) => (s.locale === savedLocale ? s : { ...s, locale: savedLocale }));
      }
    } catch { /* Ignore storage access errors. */ }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(localeStorageKey, data.locale);
    } catch { /* Ignore storage access errors. */ }
  }, [data.locale, ready]);

  const hydrateCatalogFromServer = useCallback<DemoContextValue["hydrateCatalogFromServer"]>(({ venues, vendors }) => setData((s) => ({
      ...s,
      venues: venues.map(mapServerVenue),
      vendors: vendors.map(mapServerVendor),
      categories: Array.from(new Set([...vendorCategories, ...vendors.map((vendor: any) => vendor.category)])),
      catalogReady: true,
    })), []);

  const hydrateFromServer = useCallback<DemoContextValue["hydrateFromServer"]>(({ account, venues, vendors, bookings }) => setData((s) => ({
      ...s,
      customers: [
        { id: account.id, name: account.name, phone: account.phone || "" },
      ],
      catalogReady: true,
      venues: venues.map(mapServerVenue),
      ...(vendors
        ? {
            vendors: vendors.map(mapServerVendor),
            categories: Array.from(new Set([...vendorCategories, ...vendors.map((vendor: any) => vendor.category)])),
          }
        : {}),
      bookings: bookings.map((booking: any) => ({
        id: booking.id,
        venueId: booking.venueId,
        customer: account.name,
        eventDate: booking.startTime.slice(0, 10),
        guests: booking.guestCount,
        packageName: booking.packageName || "Hall Reservation",
        total: Number(booking.subtotalEtb ?? 0),
        deposit: Number(booking.depositRequiredEtb ?? 0),
        status:
          booking.status === "confirmed" ? "Confirmed" : booking.status === "cancelled" ? "Canceled" : "Requested",
        createdAt: booking.createdAt.slice(0, 10),
        source: "Platform",
        notes: booking.notes || undefined,
      })),
    })), []);

  const setSavedState = useCallback<DemoContextValue["setSavedState"]>(
    ({ venues, vendors }) =>
      setData((s) => ({ ...s, savedVenues: venues, savedVendors: vendors })),
    []
  );

  const toggleSaved = useCallback<DemoContextValue["toggleSaved"]>((vendorId) => {
    let nextSaved = true;
    setData((s) => {
      const exists = s.savedVendors.includes(vendorId);
      nextSaved = !exists;
      return {
        ...s,
        savedVendors: exists
          ? s.savedVendors.filter((id) => id !== vendorId)
          : [vendorId, ...s.savedVendors],
      };
    });
    fetch("/api/saved", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "vendor", id: vendorId, saved: nextSaved }),
    })
      .then(async (res) => {
        if (res.status === 401 && typeof window !== "undefined") {
          window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
          return;
        }
        if (res.ok) {
          const payload = await res.json();
          setData((s) => ({
            ...s,
            savedVenues: Array.isArray(payload.venues) ? payload.venues : s.savedVenues,
            savedVendors: Array.isArray(payload.vendors) ? payload.vendors : s.savedVendors,
          }));
        } else {
          setData((s) => ({
            ...s,
            savedVendors: nextSaved
              ? s.savedVendors.filter((id) => id !== vendorId)
              : [vendorId, ...s.savedVendors],
          }));
        }
      })
      .catch(() => {});
  }, []);

  const toggleSavedVenue = useCallback<DemoContextValue["toggleSavedVenue"]>((venueId) => {
    let nextSaved = true;
    setData((s) => {
      const list = s.savedVenues ?? [];
      const exists = list.includes(venueId);
      nextSaved = !exists;
      return {
        ...s,
        savedVenues: exists ? list.filter((id) => id !== venueId) : [venueId, ...list],
      };
    });
    fetch("/api/saved", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "venue", id: venueId, saved: nextSaved }),
    })
      .then(async (res) => {
        if (res.status === 401 && typeof window !== "undefined") {
          window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
          return;
        }
        if (res.ok) {
          const payload = await res.json();
          setData((s) => ({
            ...s,
            savedVenues: Array.isArray(payload.venues) ? payload.venues : s.savedVenues,
            savedVendors: Array.isArray(payload.vendors) ? payload.vendors : s.savedVendors,
          }));
        } else {
          setData((s) => ({
            ...s,
            savedVenues: nextSaved
              ? (s.savedVenues ?? []).filter((id) => id !== venueId)
              : [venueId, ...(s.savedVenues ?? [])],
          }));
        }
      })
      .catch(() => {});
  }, []);

  const setRole = useCallback<DemoContextValue["setRole"]>(
    (role) => setData((s) => (s.role === role ? s : { ...s, role })),
    []
  );
  const setLocale = useCallback<DemoContextValue["setLocale"]>(
    (locale) => setData((s) => (s.locale === locale ? s : { ...s, locale })),
    []
  );

  const value = useMemo<DemoContextValue>(() => ({
    ...data,
    setRole,
    setStaffRole: (staffRole) => setData((s) => ({ ...s, staffRole })),
    setLocale,
    setPreviewVendorId: (previewVendorId) => setData((s) => ({ ...s, previewVendorId })),
    setPaymentOutcome: (paymentOutcome) => setData((s) => ({ ...s, paymentOutcome })),
    setFeeTiming: (feeTiming) => setData((s) => ({ ...s, feeTiming })),
    setContactRules: (contactVenueAfterDeposit, contactVendorAfterAcceptance) => setData((s) => ({ ...s, contactVenueAfterDeposit, contactVendorAfterAcceptance })),
    createBooking: (input) => {
      const booking: Booking = { ...input, id: input.id || `BK-${Date.now()}`, status: "Requested", createdAt: new Date().toISOString().slice(0, 10), source: input.source || "Platform" };
      setData((s) => ({ ...s, bookings: [booking, ...s.bookings] }));
      return booking;
    },
    updateBooking: (booking) => setData((s) => ({ ...s, bookings: s.bookings.some((item) => item.id === booking.id) ? s.bookings.map((item) => item.id === booking.id ? booking : item) : [booking, ...s.bookings] })),
    setBookingStatus: (id, status) => setData((s) => ({ ...s, bookings: s.bookings.map((booking) => booking.id === id ? { ...booking, status } : booking) })),
    rescheduleBooking: (id, eventDate) => setData((s) => ({ ...s, bookings: s.bookings.map((booking) => booking.id === id ? { ...booking, eventDate, status: "Requested" } : booking) })),
    createInquiry: (input) => ({ ...input, id: "", status: "New" }),
    setInquiryStatus: () => {},
    toggleSaved,
    toggleSavedVenue,
    setSavedState,
    recordRefund: () => {},
    saveVenue: () => {},
    saveVendor: () => {},
    removeVendor: () => {},
    saveCustomer: () => {},
    saveStaffAccount: () => {},
    setFeeRecord: () => {},
    saveRevenueModel: () => {},
    saveCategories: () => {},
    saveStaticContent: () => {},
    saveNotificationPreferences: (notificationPreferences) => setData((s) => ({ ...s, notificationPreferences })),
    addAuditRecord: () => {},
    isDateHeld: (venueId, date, exceptId) => data.bookings.some((booking) => booking.id !== exceptId && booking.venueId === venueId && booking.eventDate === date && (booking.status === "Reserved" || booking.status === "Confirmed")),
    conflictsFor: () => [],
    hydrateCatalogFromServer,
    hydrateFromServer,
  }), [data, hydrateCatalogFromServer, hydrateFromServer, setLocale, setRole, setSavedState, toggleSaved, toggleSavedVenue]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useDemo() {
  const context = useContext(Context);
  if (!context) throw new Error("useDemo must be used inside DemoProvider");
  return context;
}
