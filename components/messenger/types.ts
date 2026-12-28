import type React from "react";

export type MessengerStatusTone = "new" | "responded" | "confirmed" | "declined";

export interface MessengerFilterTab<K extends string = string> {
  key: K;
  label: string;
  count: number;
}

export interface MessengerThread {
  id: string;
  customerName: string;
  customerPhone?: string | null;
  preview: string;
  timestamp?: string | null;
  statusKey: string;
  statusTone: MessengerStatusTone;
  statusLabel: string;
  unreadCount?: number;
  needsAttention?: boolean;
  lastFromPartner?: boolean;
  eventDate?: string | null;
  searchText?: string;
}

export interface MessengerMessage {
  id: string;
  isPartnerSender: boolean;
  senderName: string;
  content: string;
  createdAt: string;
  isAutoReply?: boolean;
  quotedTotalEtb?: number | null;
  quotedDepositEtb?: number | null;
  attachmentUrl?: string | null;
  moderationFlagged?: boolean;
}

export interface MessengerPendingPayment {
  id: string;
  amountEtb: number;
  provider: string;
  referenceCode: string;
  agreedTotalEtb?: number | null;
  receiptImageUrl?: string | null;
  isDisputed?: boolean;
}

export interface MessengerInfoRow {
  label: string;
  value: React.ReactNode;
  tabular?: boolean;
}

export interface MessengerFaqConfig {
  partnerType: "vendor" | "venue";
  partnerId: string;
  partnerName?: string;
  listingPriceRange?: string | null;
}

export function getInitials(name?: string | null): string {
  const clean = (name || "Customer").trim();
  if (!clean) return "C";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function formatShortTime(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function formatDateDivider(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isToday) {
    return `Today, ${d.toLocaleDateString([], { month: "short", day: "numeric" })}`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();
  if (isYesterday) return "Yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

export function formatBubbleTime(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function dayKey(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function isImageUrl(url: string): boolean {
  return /\.(png|jpe?g|webp|avif|gif)(\?|$)/i.test(url) || url.startsWith("data:image/");
}
