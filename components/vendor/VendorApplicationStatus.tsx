"use client";

import React, { useEffect, useState } from "react";
import { Link } from "@/lib/nav";
import { useDemo } from "@/lib/store";
import { t } from "@/lib/i18n";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { StatusBadge } from "@/components/StatusBadge";
import {
  categoryLabel,
  fetchOwnedVendor,
  Heading,
  VendorListingSubnav,
  type OwnedVendor,
} from "./shared";

export function VendorApplicationStatus() {
  const { locale } = useDemo();
  const [loading, setLoading] = useState(true);
  const [vendor, setVendor] = useState<OwnedVendor | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchOwnedVendor()
      .then((found) => {
        if (!cancelled) setVendor(found);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return <LoadingSkeleton label="Loading application status…" rows={4} compact />;
  }

  if (!vendor) {
    return (
      <section className="adm-panel vnd-empty">
        <Heading
          title={t("applicationStatus", locale)}
          description="You have not submitted a vendor listing yet."
        />
        <Link className="btn btn-primary" href="/vendor/apply">
          {t("vendorApplyTitle", locale)}
        </Link>
      </section>
    );
  }

  const badgeStatus =
    vendor.applicationStatus === "needs_changes"
      ? "Needs changes"
      : vendor.applicationStatus === "approved"
        ? "Approved"
        : vendor.applicationStatus === "rejected"
          ? "Rejected"
          : "Pending";

  const description =
    badgeStatus === "Pending"
      ? "Your listing is under review by Addis Gathering operations and is not yet visible in the public directory."
      : badgeStatus === "Needs changes"
        ? "Our team requested updates to your listing. Update your details and save to resubmit for review."
        : badgeStatus === "Rejected"
          ? "This application was declined. Contact support if you need additional details."
          : vendor.status === "suspended"
            ? "Your vendor listing is currently suspended."
            : "Your vendor listing is approved and active in the public directory.";

  return (
    <div className="adm-bento vnd-stack vendor-content-page vendor-application-page">
      <Heading title={t("applicationStatus", locale)} description={vendor.name} />

      <VendorListingSubnav active="application" applicationStatus={vendor.applicationStatus} />

      <section className="adm-panel vnd-stack">
        <div className="vnd-header-row" style={{ alignItems: "flex-start" }}>
          <div>
            <p className="eyebrow" style={{ margin: 0 }}>
              {categoryLabel(vendor.category, locale)} · {vendor.area || "Addis Ababa"}
            </p>
            <h2 style={{ margin: "4px 0 0", fontSize: "20px" }}>{vendor.name}</h2>
          </div>
          <StatusBadge status={badgeStatus} locale={locale} />
        </div>

        <p className="vnd-muted" style={{ margin: 0, fontSize: "14px", lineHeight: 1.55 }}>
          {description}
        </p>

        {vendor.reviewNote && (
          <div className="vnd-banner is-info">
            <div>
              <strong>Reviewer note</strong>
              <p style={{ margin: "4px 0 0" }}>{vendor.reviewNote}</p>
            </div>
          </div>
        )}

        <div className="vnd-header-actions">
          <Link className="btn btn-primary" href="/vendor/profile">
            {t("vendorListingEditorTitle", locale)}
          </Link>
          <Link className="btn btn-secondary" href="/vendor">
            {t("vendorProfileBack", locale)}
          </Link>
        </div>
      </section>
    </div>
  );
}
