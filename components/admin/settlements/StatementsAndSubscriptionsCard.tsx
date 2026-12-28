"use client";

import "@/app/styles/admin-bento.css";
import React from "react";
import { ShieldCheck } from "lucide-react";
import type { SubscriptionRecord, VenueItem } from "./types";

const SUBSCRIPTION_STATUS_LABELS: Record<string, string> = {
  onboarding_grace: "Setup grace period",
  active: "Active",
  past_due: "Payment overdue",
  suspended: "Suspended",
};

function subscriptionStatusLabel(status: string): string {
  return SUBSCRIPTION_STATUS_LABELS[status] || status.replace(/_/g, " ");
}

interface StatementsAndSubscriptionsCardProps {
  subscriptions: SubscriptionRecord[];
  selectedVenue: VenueItem | null;
  isSuperAdmin: boolean;
  busyId: string | null;
  onSubscriptionStatusChange: (
    partnerType: "venue" | "vendor",
    partnerId: string,
    status: "onboarding_grace" | "active" | "past_due" | "suspended"
  ) => void;
}

export function StatementsAndSubscriptionsCard({
  subscriptions,
  selectedVenue,
  isSuperAdmin,
  busyId,
  onSubscriptionStatusChange,
}: StatementsAndSubscriptionsCardProps) {
  const allowedStatuses = [
    "onboarding_grace",
    "past_due",
    ...(isSuperAdmin ? (["active", "suspended"] as const) : []),
  ] as const;

  return (
    <div className="adm-panel">
      <h3 className="adm-panel-title">
        <ShieldCheck size={16} className="adm-set-icon-accent" aria-hidden="true" />
        Partner Annual Subscriptions &amp; Hard-Lock Controls ({subscriptions.length})
      </h3>

      {selectedVenue && (
        <div className="adm-set-row is-compact is-flex">
          <span className="adm-set-sub">
            Quick Set for <strong>{selectedVenue.name}</strong>:
          </span>
          <div className="adm-set-actions">
            {allowedStatuses.map((st) => (
              <button
                key={st}
                type="button"
                className="btn btn-secondary adm-set-btn-xs"
                disabled={busyId === `sub-${selectedVenue.id}`}
                onClick={() => onSubscriptionStatusChange("venue", selectedVenue.id, st)}
              >
                {subscriptionStatusLabel(st)}
              </button>
            ))}
          </div>
        </div>
      )}

      {subscriptions.length === 0 ? (
        <p className="adm-set-empty">No subscriptions initialized yet.</p>
      ) : (
        <div className="adm-set-list is-tight">
          {subscriptions.map((sub) => (
            <div
              key={sub.id}
              className={`adm-set-row is-compact is-flex ${sub.isLocked ? "is-danger" : ""}`}
            >
              <div>
                <strong>{sub.partnerName}</strong> ({sub.partnerType}) · Status:{" "}
                <strong
                  className={
                    sub.isLocked ? "adm-set-status-locked" : "adm-set-status-ok"
                  }
                >
                  {subscriptionStatusLabel(sub.effectiveStatus || sub.status)}
                </strong>
                {sub.isLocked && (
                  <>
                    {" "}
                    <span className="adm-pill adm-pill-danger">LOCKED</span>
                  </>
                )}{" "}
                · Fee: <span className="adm-mono">ETB {Number(sub.annualFeeEtb).toLocaleString()}</span>{" "}
                · Ends: {new Date(sub.currentPeriodEnd).toLocaleDateString()}
              </div>
              <div className="adm-set-actions">
                {allowedStatuses.map((st) => (
                  <button
                    key={st}
                    type="button"
                    className="btn btn-secondary adm-set-btn-xs"
                    disabled={busyId === `sub-${sub.partnerId}`}
                    onClick={() => onSubscriptionStatusChange(sub.partnerType, sub.partnerId, st)}
                  >
                    {subscriptionStatusLabel(st)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
