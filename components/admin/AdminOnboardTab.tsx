"use client";

import React from "react";
import Link from "next/link";
import { Building2, Check, CheckCircle2, Copy, HelpCircle, UserPlus } from "lucide-react";
import type { OnboardResult } from "./types";

interface AdminOnboardTabProps {
  onboardResult: OnboardResult | null;
  copiedLink: boolean;
  setCopiedLink: React.Dispatch<React.SetStateAction<boolean>>;
  partnerManagementMode: "concierge_managed" | "co_managed" | "self_managed";
  setPartnerManagementMode: (mode: "concierge_managed" | "co_managed" | "self_managed") => void;
  partnerListingStatus: "draft" | "published";
  setPartnerListingStatus: (status: "draft" | "published") => void;
  partnerVenueName: string;
  setPartnerVenueName: (v: string) => void;
  partnerArea: string;
  setPartnerArea: (v: string) => void;
  partnerType: string;
  setPartnerType: (v: string) => void;
  partnerStartingPrice: string;
  setPartnerStartingPrice: (v: string) => void;
  partnerDepositType: "percentage" | "fixed";
  setPartnerDepositType: (v: "percentage" | "fixed") => void;
  partnerDepositValue: string;
  setPartnerDepositValue: (v: string) => void;
  partnerContactPhone: string;
  setPartnerContactPhone: (v: string) => void;
  partnerDesc: string;
  setPartnerDesc: (v: string) => void;
  partnerManagerName: string;
  setPartnerManagerName: (v: string) => void;
  partnerManagerPhone: string;
  setPartnerManagerPhone: (v: string) => void;
  partnerManagerTitle: string;
  setPartnerManagerTitle: (v: string) => void;
  onboardingPartner: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

export function AdminOnboardTab({
  onboardResult,
  copiedLink,
  setCopiedLink,
  partnerManagementMode,
  setPartnerManagementMode,
  partnerListingStatus,
  setPartnerListingStatus,
  partnerVenueName,
  setPartnerVenueName,
  partnerArea,
  setPartnerArea,
  partnerType,
  setPartnerType,
  partnerStartingPrice,
  setPartnerStartingPrice,
  partnerDepositType,
  setPartnerDepositType,
  partnerDepositValue,
  setPartnerDepositValue,
  partnerContactPhone,
  setPartnerContactPhone,
  partnerDesc,
  setPartnerDesc,
  partnerManagerName,
  setPartnerManagerName,
  partnerManagerPhone,
  setPartnerManagerPhone,
  partnerManagerTitle,
  setPartnerManagerTitle,
  onboardingPartner,
  onSubmit,
}: AdminOnboardTabProps) {
  return (
    <div className="adm-bento">
      <div className="adm-header adm-reveal" style={{ "--stagger": 0 } as React.CSSProperties}>
        <div>
          <p className="adm-eyebrow">Partner Expansion</p>
          <h1 className="adm-title">Onboard Partner Venue</h1>
          <p className="adm-subtitle">
            Choose Concierge Setup to enter halls, pricing, and photos yourself, or invite the lead manager directly.
          </p>
        </div>
      </div>

      {onboardResult && (
        <div className="adm-banner-success adm-reveal" style={{ "--stagger": 0 } as React.CSSProperties}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <CheckCircle2 size={18} />
              <strong style={{ fontSize: "14px" }}>
                Venue registered ({onboardResult.listingStatus} · {onboardResult.managementMode.replace("_", " ")})
              </strong>
            </div>
            <Link href={onboardResult.workspaceUrl} className="adm-action-btn is-primary">
              <Building2 size={14} />
              <span>Open in Venue Workspace →</span>
            </Link>
          </div>
          <p style={{ fontSize: "13px", margin: 0, opacity: 0.92 }}>
            {onboardResult.managerName ? (
              <>
                <strong>{onboardResult.venueName}</strong> registered for manager{" "}
                <strong>{onboardResult.managerName}</strong> (
                <span className="adm-mono">{onboardResult.managerPhone}</span>).
              </>
            ) : (
              <>
                <strong>{onboardResult.venueName}</strong> created in Concierge Mode with no manager assigned yet. Open Venue Workspace above to enter halls, pricing, and photos before publishing.
              </>
            )}
          </p>

          {onboardResult.inviteUrl && (
            <>
              <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                <input
                  type="text"
                  readOnly
                  className="adm-field adm-mono"
                  style={{ flex: 1, minWidth: "260px", fontSize: "12.5px" }}
                  value={onboardResult.inviteUrl}
                />
                <button
                  type="button"
                  className="adm-action-btn is-primary"
                  onClick={() => {
                    if (onboardResult.inviteUrl) {
                      navigator.clipboard.writeText(onboardResult.inviteUrl);
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 3000);
                    }
                  }}
                >
                  {copiedLink ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedLink ? "Link Copied" : "Copy Invite Link"}</span>
                </button>
              </div>
              <span style={{ fontSize: "12px", opacity: 0.85 }}>
                Send this URL directly to the manager via Telegram or SMS to activate their account.
              </span>
            </>
          )}
        </div>
      )}

      {/* Setup Mode Selector */}
      <section className="adm-panel adm-reveal" style={{ "--stagger": 1 } as React.CSSProperties}>
        <div>
          <h2 className="adm-panel-title">Onboarding &amp; Management Mode</h2>
          <p className="adm-panel-sub">Select who enters listing details and handles customer inquiries.</p>
        </div>
        <div className="adm-mode-grid">
          {[
            {
              id: "concierge_managed" as const,
              title: "Concierge Managed",
              desc: "Our team enters halls, photos, and pricing and handles bookings & inquiries.",
            },
            {
              id: "co_managed" as const,
              title: "Co-Managed (Shared)",
              desc: "Invite the venue manager now while our operations team can still assist.",
            },
            {
              id: "self_managed" as const,
              title: "Self-Managed (Partner)",
              desc: "Venue team enters their own info and handles operations exclusively.",
            },
          ].map((modeOption) => {
            const active = partnerManagementMode === modeOption.id;
            return (
              <button
                key={modeOption.id}
                type="button"
                className={`adm-mode-card ${active ? "is-active" : ""}`}
                onClick={() => {
                  setPartnerManagementMode(modeOption.id);
                  setPartnerListingStatus(modeOption.id === "concierge_managed" ? "draft" : "published");
                }}
              >
                <div className="adm-mode-title">{modeOption.title}</div>
                <div className="adm-mode-desc">{modeOption.desc}</div>
              </button>
            );
          })}
        </div>
      </section>

      <form onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        <div className="adm-form-split">
          <section className="adm-panel adm-reveal" style={{ "--stagger": 2 } as React.CSSProperties}>
            <div style={{ borderBottom: "1px solid var(--adm-row-divider)", paddingBottom: "10px" }}>
              <h2 className="adm-panel-title">1. Venue Details &amp; Initial Pricing</h2>
              <p className="adm-panel-sub">Basic identity, starting rate, and deposit policy.</p>
            </div>

            <div>
              <label htmlFor="pv-name" className="adm-label">
                Venue name *
              </label>
              <input
                id="pv-name"
                type="text"
                className="adm-field"
                placeholder="e.g. Capital Hotel & Spa"
                value={partnerVenueName}
                onChange={(e) => setPartnerVenueName(e.target.value)}
                required
              />
            </div>

            <div className="adm-form-row-2">
              <div>
                <label htmlFor="pv-area" className="adm-label">
                  Sub-city or area *
                </label>
                <input
                  id="pv-area"
                  type="text"
                  className="adm-field"
                  placeholder="e.g. Bole / Yeka"
                  value={partnerArea}
                  onChange={(e) => setPartnerArea(e.target.value)}
                  required
                />
              </div>

              <div>
                <label htmlFor="pv-type" className="adm-label">
                  Venue type *
                </label>
                <select
                  id="pv-type"
                  className="adm-select"
                  value={partnerType}
                  onChange={(e) => setPartnerType(e.target.value)}
                >
                  <option value="Hotel ballroom">Hotel ballroom</option>
                  <option value="Wedding hall">Wedding hall</option>
                  <option value="Conference space">Conference space</option>
                  <option value="Garden venue">Garden venue</option>
                </select>
              </div>
            </div>

            <div className="adm-form-row-3">
              <div>
                <label htmlFor="pv-start-price" className="adm-label">
                  Starting Price (ETB)
                </label>
                <input
                  id="pv-start-price"
                  type="number"
                  min={0}
                  className="adm-field adm-mono"
                  value={partnerStartingPrice}
                  onChange={(e) => setPartnerStartingPrice(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="pv-dep-type" className="adm-label">
                  Deposit Type
                </label>
                <select
                  id="pv-dep-type"
                  className="adm-select"
                  value={partnerDepositType}
                  onChange={(e) => setPartnerDepositType(e.target.value as "percentage" | "fixed")}
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed (ETB)</option>
                </select>
              </div>
              <div>
                <label htmlFor="pv-dep-val" className="adm-label">
                  Deposit {partnerDepositType === "percentage" ? "(%)" : "(ETB)"}
                </label>
                <input
                  id="pv-dep-val"
                  type="number"
                  min={0}
                  max={partnerDepositType === "percentage" ? 100 : undefined}
                  className="adm-field adm-mono"
                  value={partnerDepositValue}
                  onChange={(e) => setPartnerDepositValue(e.target.value)}
                />
              </div>
            </div>

            <div className="adm-form-row-2">
              <div>
                <label htmlFor="pv-contact" className="adm-label">
                  Front desk phone
                </label>
                <input
                  id="pv-contact"
                  type="tel"
                  className="adm-field adm-mono"
                  placeholder="e.g. 0116672100"
                  value={partnerContactPhone}
                  onChange={(e) => setPartnerContactPhone(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="pv-status" className="adm-label">
                  Initial visibility
                </label>
                <select
                  id="pv-status"
                  className="adm-select"
                  value={partnerListingStatus}
                  onChange={(e) => setPartnerListingStatus(e.target.value as "draft" | "published")}
                >
                  <option value="draft">Draft (Hidden until ready)</option>
                  <option value="published">Published (Live immediately)</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="pv-desc" className="adm-label">
                Description
              </label>
              <textarea
                id="pv-desc"
                rows={3}
                className="adm-textarea"
                placeholder="Capacity, catering standards, and amenities…"
                value={partnerDesc}
                onChange={(e) => setPartnerDesc(e.target.value)}
              />
            </div>
          </section>

          <section className="adm-panel adm-reveal" style={{ "--stagger": 3 } as React.CSSProperties}>
            <div style={{ borderBottom: "1px solid var(--adm-row-divider)", paddingBottom: "10px" }}>
              <h2 className="adm-panel-title">
                2. Manager Account &amp; Access
              </h2>
              <p className="adm-panel-sub">
                {partnerManagementMode === "concierge_managed"
                  ? "Optional for Concierge Managed venues."
                  : "Required to generate the manager setup link."}
              </p>
            </div>

            <div>
              <label htmlFor="pm-name" className="adm-label">
                Manager full name {partnerManagementMode !== "concierge_managed" && "*"}
              </label>
              <input
                id="pm-name"
                type="text"
                className="adm-field"
                placeholder="e.g. Daniel Banquet Director"
                value={partnerManagerName}
                onChange={(e) => setPartnerManagerName(e.target.value)}
                required={partnerManagementMode !== "concierge_managed"}
              />
            </div>

            <div>
              <label htmlFor="pm-phone" className="adm-label">
                Manager phone (sign-in) {partnerManagementMode !== "concierge_managed" && "*"}
              </label>
              <input
                id="pm-phone"
                type="tel"
                className="adm-field adm-mono"
                placeholder="e.g. 0911223344 or +251911223344"
                value={partnerManagerPhone}
                onChange={(e) => setPartnerManagerPhone(e.target.value)}
                required={partnerManagementMode !== "concierge_managed"}
              />
              <span className="adm-hint">
                {partnerManagementMode === "concierge_managed"
                  ? "Leave blank if the hotel has not nominated a login user yet — you can assign an owner later."
                  : "Used as the manager's sign-in phone number."}
              </span>
            </div>

            <div>
              <label htmlFor="pm-title" className="adm-label">
                Job title
              </label>
              <input
                id="pm-title"
                type="text"
                className="adm-field"
                placeholder="e.g. Director of Banquets & Events"
                value={partnerManagerTitle}
                onChange={(e) => setPartnerManagerTitle(e.target.value)}
              />
            </div>

            <div className="adm-banner-info" style={{ marginTop: "auto" }}>
              <HelpCircle size={14} style={{ display: "inline", verticalAlign: "text-bottom", marginRight: "6px" }} />
              {partnerManagementMode === "concierge_managed"
                ? "In Concierge Mode, your team enters venue details and handles bookings & inquiries on their behalf."
                : "Submitting creates the venue profile and generates a secure invite link for the manager."}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: "6px" }}>
              <button
                type="submit"
                className="adm-action-btn is-primary"
                style={{ padding: "10px 18px", fontSize: "13px" }}
                disabled={
                  onboardingPartner ||
                  !partnerVenueName ||
                  (partnerManagementMode !== "concierge_managed" && !partnerManagerPhone)
                }
              >
                <UserPlus size={15} />
                <span>
                  {onboardingPartner
                    ? "Registering…"
                    : partnerManagementMode === "concierge_managed"
                    ? "Create Concierge Venue"
                    : "Register Venue & Create Invite Link"}
                </span>
              </button>
            </div>
          </section>
        </div>
      </form>
    </div>
  );
}
