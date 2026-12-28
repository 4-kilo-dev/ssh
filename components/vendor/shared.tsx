"use client";

import React from "react";
import { CheckCircle2, Eye, Pencil } from "lucide-react";
import { Link } from "@/lib/nav";
import { t } from "@/lib/i18n";
import { useDemo } from "@/lib/store";
import "@/app/styles/vendor-bento.css";

export const categoryKeys: Record<string, string> = {
  Photography: "categoryPhotography",
  Catering: "categoryCatering",
  Decor: "categoryDecor",
  "Decor & Stage": "categoryDecor",
  "Music & sound": "categoryMusic",
  "Sound & DJ": "categoryMusic",
  Beauty: "categoryBeauty",
  Video: "categoryVideo",
  Flowers: "categoryFlowers",
};

export interface OwnedVendor {
  id: string;
  name: string;
  category: string;
  description?: string | null;
  priceRange?: string | null;
  startingPriceEtb?: number | null;
  phone?: string | null;
  email?: string | null;
  area: string | null;
  services?: string[];
  media?: string[];
  videos?: string[];
  status: "pending" | "active" | "suspended";
  applicationStatus: "pending" | "needs_changes" | "approved" | "rejected";
  reviewNote?: string | null;
}

export async function fetchOwnedVendor(): Promise<OwnedVendor | null> {
  const res = await fetch("/api/vendors?mine=true");
  if (!res.ok) return null;
  const data = await res.json().catch(() => ({}));
  const list = Array.isArray(data?.vendors) ? data.vendors : [];
  return (list[0] as OwnedVendor) ?? null;
}

export function localCategory(value: string, locale: "en" | "am") {
  return categoryKeys[value] ? t(categoryKeys[value], locale) : value;
}

export const categoryLabel = localCategory;

export function splitLines(value: string) {
  return value
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function useListLoading() {
  const { catalogReady } = useDemo();
  return !catalogReady;
}

export function Heading({
  title,
  description,
  eyebrow,
  actions,
}: {
  title: string;
  description?: string;
  eyebrow?: string;
  actions?: React.ReactNode;
}) {
  const { locale } = useDemo();
  return (
    <header className="vnd-header-row">
      <div className="page-heading">
        <p className="eyebrow">{eyebrow || t("vendorPortal", locale)}</p>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions ? <div className="vnd-header-actions">{actions}</div> : null}
    </header>
  );
}

export function VendorListingSubnav({
  active,
  applicationStatus,
}: {
  active: "profile" | "preview" | "application";
  applicationStatus?: string | null;
}) {
  const needsBadge = Boolean(applicationStatus && applicationStatus !== "approved");
  const statusLabel = applicationStatus
    ? applicationStatus === "needs_changes"
      ? "Action needed"
      : applicationStatus === "pending"
      ? "Pending"
      : applicationStatus.replace(/_/g, " ")
    : "";

  return (
    <nav className="mgr-subtabs" aria-label="Listing sections">
      <Link
        href="/vendor/profile"
        className={`mgr-subtab ${active === "profile" ? "active" : ""}`}
      >
        <Pencil size={14} aria-hidden="true" />
        <span>Edit Listing</span>
      </Link>
      <Link
        href="/vendor/listing-preview"
        className={`mgr-subtab ${active === "preview" ? "active" : ""}`}
      >
        <Eye size={14} aria-hidden="true" />
        <span>Customer Preview</span>
      </Link>
      <Link
        href="/vendor/application"
        className={`mgr-subtab ${active === "application" ? "active" : ""}`}
      >
        <CheckCircle2 size={14} aria-hidden="true" />
        <span>Application Status</span>
        {needsBadge && <span className="mgr-subtab-count">{statusLabel}</span>}
      </Link>
    </nav>
  );
}
