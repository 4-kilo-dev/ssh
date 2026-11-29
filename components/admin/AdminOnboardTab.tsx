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
    <div className="card" style={{ padding: "20px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
      <div style={{ marginBottom: "18px", borderBottom: "1px solid var(--line)", paddingBottom: "14px" }}>
        <div style={{ fontSize: "11px", fontWeight: 600, color: "var(--teal)", marginBottom: "3px" }}>
          Partner expansion &amp; concierge setup
        </div>
        <h2 style={{ fontSize: "16px", fontWeight: 600, margin: "0 0 4px", display: "flex", alignItems: "center", gap: "8px" }}>
          <Building2 size={18} style={{ color: "var(--teal)" }} />
          Register venue
        </h2>
        <p style={{ margin: 0, color: "var(--muted)", fontSize: "13px" }}>
          Choose Concierge Setup to enter their halls, pricing, and photos yourself (manager phone optional), or invite the lead manager directly.
        </p>
      </div>

      {onboardResult && (
        <div
          style={{
            padding: "14px 18px",
            background: "#ecfdf5",
            border: "1px solid #a7f3d0",
            borderRadius: "8px",
            marginBottom: "20px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px", marginBottom: "6px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <CheckCircle2 size={18} style={{ color: "#059669" }} />
              <strong style={{ color: "#065f46", fontSize: "14px" }}>
                Venue registered ({onboardResult.listingStatus} · {onboardResult.managementMode.replace("_", " ")})
              </strong>
            </div>
            <Link
              href={onboardResult.workspaceUrl}
              className="btn btn-primary"
              style={{ fontSize: "12px", padding: "6px 12px", display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <Building2 size={14} />
              <span>Open in Venue Workspace →</span>
            </Link>
          </div>
          <p style={{ fontSize: "13px", color: "#047857", margin: "0 0 10px" }}>
            {onboardResult.managerName ? (
              <>
                <strong>{onboardResult.venueName}</strong> registered for manager{" "}
                <strong>{onboardResult.managerName}</strong> ({onboardResult.managerPhone}).
              </>
            ) : (
              <>
                <strong>{onboardResult.venueName}</strong> created in Concierge Mode with no manager assigned yet. Open Venue Workspace above to enter halls, pricing, and photos before publishing.
              </>
            )}
          </p>

          {onboardResult.inviteUrl && (
            <>
              <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
                <input
                  type="text"
                  readOnly
                  className="field"
                  style={{ flex: 1, minWidth: 280, padding: "8px 12px", background: "#fff", fontSize: "13px", fontFamily: "monospace" }}
                  value={onboardResult.inviteUrl}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ fontSize: "12px", display: "flex", alignItems: "center", gap: "6px" }}
                  onClick={() => {
                    if (onboardResult.inviteUrl) {
                      navigator.clipboard.writeText(onboardResult.inviteUrl);
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 3000);
                    }
                  }}
                >
                  {copiedLink ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedLink ? "Link copied" : "Copy invite link"}</span>
                </button>
              </div>
              <p style={{ margin: "8px 0 0", fontSize: "12px", color: "#065f46" }}>
                Send this URL directly to the manager via Telegram or SMS to activate their account.
              </p>
            </>
          )}
        </div>
      )}

      {/* Setup Mode Selector */}
      <div style={{ marginBottom: "18px", padding: "14px", background: "#f8faf9", borderRadius: "8px", border: "1px solid var(--line)" }}>
        <div style={{ fontSize: "12px", fontWeight: 600, marginBottom: "8px", color: "var(--ink)" }}>
          Onboarding &amp; Management Mode
        </div>
        <div className="form-grid-3col">
          {[
            {
              id: "concierge_managed" as const,
              title: "Concierge (We manage it)",
              desc: "Enter halls, photos & pricing for them; handle bookings & inquiries.",
            },
            {
              id: "co_managed" as const,
              title: "Co-Managed (Shared)",
              desc: "Invite the venue manager now while our team can still assist.",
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
                onClick={() => {
                  setPartnerManagementMode(modeOption.id);
                  setPartnerListingStatus(modeOption.id === "concierge_managed" ? "draft" : "published");
                }}
                style={{
                  textAlign: "left",
                  padding: "10px 12px",
                  borderRadius: "8px",
                  border: `2px solid ${active ? "var(--teal)" : "var(--line)"}`,
                  background: active ? "var(--teal-soft)" : "#fff",
                  cursor: "pointer",
                }}
              >
                <div style={{ fontSize: "13px", fontWeight: 700, color: active ? "var(--teal-dark)" : "var(--ink)" }}>
                  {modeOption.title}
                </div>
                <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "3px", lineHeight: 1.35 }}>
                  {modeOption.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <form onSubmit={onSubmit}>
        <div className="form-grid-2col" style={{ marginBottom: "20px" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "12px", padding: "16px", background: "#fafbf9", borderRadius: "8px", border: "1px solid #eef2ee" }}>
            <div style={{ fontWeight: 600, fontSize: "13px", color: "var(--ink)", borderBottom: "1px solid var(--line)", paddingBottom: "6px" }}>
              1. Venue details &amp; initial pricing
            </div>

            <div>
              <label htmlFor="pv-name" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                Venue name *
              </label>
              <input
                id="pv-name"
                type="text"
                className="field"
                placeholder="e.g. Capital Hotel & Spa"
                value={partnerVenueName}
                onChange={(e) => setPartnerVenueName(e.target.value)}
                required
              />
            </div>

            <div className="form-grid-2col">
              <div>
                <label htmlFor="pv-area" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                  Sub-city or area *
                </label>
                <input
                  id="pv-area"
                  type="text"
                  className="field"
                  placeholder="e.g. Bole / Yeka"
                  value={partnerArea}
                  onChange={(e) => setPartnerArea(e.target.value)}
                  required
                />
              </div>

              <div>
                <label htmlFor="pv-type" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                  Venue type *
                </label>
                <select id="pv-type" className="field" value={partnerType} onChange={(e) => setPartnerType(e.target.value)}>
                  <option value="Hotel ballroom">Hotel ballroom</option>
                  <option value="Wedding hall">Wedding hall</option>
                  <option value="Conference space">Conference space</option>
                  <option value="Garden venue">Garden venue</option>
                </select>
              </div>
            </div>

            <div className="form-grid-3col">
              <div>
                <label htmlFor="pv-start-price" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                  Starting Price (ETB)
                </label>
                <input
                  id="pv-start-price"
                  type="number"
                  min={0}
                  className="field"
                  value={partnerStartingPrice}
                  onChange={(e) => setPartnerStartingPrice(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="pv-dep-type" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                  Deposit Type
                </label>
                <select
                  id="pv-dep-type"
                  className="field"
                  value={partnerDepositType}
                  onChange={(e) => setPartnerDepositType(e.target.value as "percentage" | "fixed")}
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed (ETB)</option>
                </select>
              </div>
              <div>
                <label htmlFor="pv-dep-val" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                  Deposit {partnerDepositType === "percentage" ? "(%)" : "(ETB)"}
                </label>
                <input
                  id="pv-dep-val"
                  type="number"
                  min={0}
                  max={partnerDepositType === "percentage" ? 100 : undefined}
                  className="field"
                  value={partnerDepositValue}
                  onChange={(e) => setPartnerDepositValue(e.target.value)}
                />
              </div>
            </div>

            <div className="form-grid-2col">
              <div>
                <label htmlFor="pv-contact" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                  Front desk phone
                </label>
                <input
                  id="pv-contact"
                  type="tel"
                  className="field"
                  placeholder="e.g. 0116672100"
                  value={partnerContactPhone}
                  onChange={(e) => setPartnerContactPhone(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="pv-status" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                  Initial visibility
                </label>
                <select
                  id="pv-status"
                  className="field"
                  value={partnerListingStatus}
                  onChange={(e) => setPartnerListingStatus(e.target.value as "draft" | "published")}
                >
                  <option value="draft">Draft (Hidden until ready)</option>
                  <option value="published">Published (Live immediately)</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="pv-desc" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                Description
              </label>
              <textarea
                id="pv-desc"
                rows={3}
                className="field"
                placeholder="Capacity, catering standards, and amenities..."
                value={partnerDesc}
                onChange={(e) => setPartnerDesc(e.target.value)}
                style={{ resize: "vertical" }}
              />
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "12px", padding: "16px", background: "#fafbf9", borderRadius: "8px", border: "1px solid #eef2ee" }}>
            <div style={{ fontWeight: 600, fontSize: "13px", color: "var(--ink)", borderBottom: "1px solid var(--line)", paddingBottom: "6px" }}>
              2. Manager details {partnerManagementMode === "concierge_managed" ? "(Optional for Concierge)" : "(Required)"}
            </div>

            <div>
              <label htmlFor="pm-name" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                Manager full name {partnerManagementMode !== "concierge_managed" && "*"}
              </label>
              <input
                id="pm-name"
                type="text"
                className="field"
                placeholder="e.g. Daniel Banquet Director"
                value={partnerManagerName}
                onChange={(e) => setPartnerManagerName(e.target.value)}
                required={partnerManagementMode !== "concierge_managed"}
              />
            </div>

            <div>
              <label htmlFor="pm-phone" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                Manager phone (login) {partnerManagementMode !== "concierge_managed" && "*"}
              </label>
              <input
                id="pm-phone"
                type="tel"
                className="field"
                placeholder="e.g. 0911223344 or +251911223344"
                value={partnerManagerPhone}
                onChange={(e) => setPartnerManagerPhone(e.target.value)}
                required={partnerManagementMode !== "concierge_managed"}
              />
              <span style={{ fontSize: "11px", color: "var(--muted)", marginTop: "4px", display: "block" }}>
                {partnerManagementMode === "concierge_managed"
                  ? "Leave blank if the hotel has not nominated a login user yet — you can assign an owner later."
                  : "Used as the manager's sign-in phone number."}
              </span>
            </div>

            <div>
              <label htmlFor="pm-title" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                Job title
              </label>
              <input
                id="pm-title"
                type="text"
                className="field"
                placeholder="e.g. Director of Banquets & Events"
                value={partnerManagerTitle}
                onChange={(e) => setPartnerManagerTitle(e.target.value)}
              />
            </div>

            <div style={{ marginTop: "auto", padding: "10px 12px", borderRadius: "8px", background: "var(--teal-soft)", fontSize: "12px", color: "var(--teal-dark)", lineHeight: 1.4 }}>
              <HelpCircle size={14} style={{ display: "inline", verticalAlign: "text-bottom", marginRight: "5px" }} />
              {partnerManagementMode === "concierge_managed"
                ? "In Concierge Mode, your team enters their info and handles bookings & inquiries on their behalf."
                : "Submitting creates the venue profile and generates an invite link for the manager."}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={
              onboardingPartner ||
              !partnerVenueName ||
              (partnerManagementMode !== "concierge_managed" && !partnerManagerPhone)
            }
            style={{ fontSize: "12px", padding: "8px 16px", display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            <UserPlus size={15} />
            <span>
              {onboardingPartner
                ? "Registering..."
                : partnerManagementMode === "concierge_managed"
                ? "Create concierge venue"
                : "Register venue & create invite link"}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
