"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import {
  CheckCircle2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { AdminResetLinkButton } from "./AdminResetLinkButton";

interface AdminVendorItem {
  id: string;
  ownerId: string;
  name: string;
  category: string;
  description: string | null;
  priceRange: string | null;
  startingPriceEtb: number | null;
  phone: string | null;
  email: string | null;
  area: string | null;
  services: string[];
  status: "pending" | "active" | "suspended";
  applicationStatus: "pending" | "needs_changes" | "approved" | "rejected";
  reviewNote: string | null;
  verified: boolean;
  boostStatus: "standard" | "boosted";
  commissionTypeOverride?: string | null;
  commissionValueOverride?: number | null;
  minPriceFloorPctOverride?: number | null;
  createdAt: string;
}

interface AdminVendorsTabProps {
  isSuperAdmin: boolean;
  onStatusMessage: (msg: { type: "success" | "error"; text: string }) => void;
  onRefreshOverview?: () => void;
}

export function AdminVendorsTab({
  isSuperAdmin,
  onStatusMessage,
  onRefreshOverview,
}: AdminVendorsTabProps) {
  const [vendors, setVendors] = useState<AdminVendorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("all");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [overrides, setOverrides] = useState<
    Record<string, { commType: string; commVal: string; floorPct: string }>
  >({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadVendors = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/vendors?includeAll=true&limit=200");
      if (res.ok) {
        const data = await res.json();
        setVendors(Array.isArray(data.vendors) ? data.vendors : []);
      }
    } catch {
      if (!silent) onStatusMessage({ type: "error", text: "Unable to load vendor applications." });
    } finally {
      if (!silent) setLoading(false);
    }
  }, [onStatusMessage]);

  useEffect(() => {
    loadVendors(false);
  }, [loadVendors]);

  useRealtimeSubscription(["vendors", "admin", "credits"], () => {
    loadVendors(true);
  });

  const updateVendorStatus = async (
    vendorId: string,
    payload: {
      applicationStatus?: "pending" | "needs_changes" | "approved" | "rejected";
      status?: "pending" | "active" | "suspended";
      reviewNote?: string;
      commissionTypeOverride?: string | null;
      commissionValueOverride?: number | null;
      minPriceFloorPctOverride?: number | null;
    },
    successText: string
  ) => {
    setBusyId(vendorId);
    try {
      const res = await fetch(`/api/vendors/${vendorId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to update vendor");
      onStatusMessage({ type: "success", text: successText });
      await loadVendors();
      onRefreshOverview?.();
    } catch (err) {
      onStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update vendor",
      });
    } finally {
      setBusyId(null);
    }
  };

  const toggleVerify = async (vendor: AdminVendorItem) => {
    setBusyId(`verify-${vendor.id}`);
    try {
      const res = await fetch(`/api/vendors/${vendor.id}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verified: !vendor.verified }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to update verification");
      onStatusMessage({
        type: "success",
        text: `${vendor.name} verification ${!vendor.verified ? "granted" : "removed"}.`,
      });
      await loadVendors();
    } catch (err) {
      onStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update verification",
      });
    } finally {
      setBusyId(null);
    }
  };

  const toggleBoost = async (vendor: AdminVendorItem) => {
    setBusyId(`boost-${vendor.id}`);
    try {
      const nextBoost = vendor.boostStatus === "boosted" ? "standard" : "boosted";
      const res = await fetch(`/api/vendors/${vendor.id}/boost`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          boostStatus: nextBoost,
          boostScore: nextBoost === "boosted" ? 100 : 0,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to update boost");
      onStatusMessage({
        type: "success",
        text: `${vendor.name} boost set to ${nextBoost}.`,
      });
      await loadVendors();
    } catch (err) {
      onStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update boost",
      });
    } finally {
      setBusyId(null);
    }
  };

  const filtered = vendors.filter((v) => {
    if (filter === "all") return true;
    if (filter === "suspended") return v.status === "suspended";
    return v.applicationStatus === filter;
  });

  const pendingCount = vendors.filter((v) => v.applicationStatus === "pending").length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "10px",
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 700, display: "flex", alignItems: "center", gap: "8px" }}>
            <Sparkles size={19} style={{ color: "var(--teal)" }} />
            Vendors &amp; Applications ({vendors.length})
          </h2>
          <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--muted)" }}>
            Review vendor applications, manage public visibility, and grant verification or boost placement.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadVendors(false)}
          disabled={loading}
          className="btn btn-secondary"
          style={{ fontSize: "12px", padding: "6px 12px", display: "inline-flex", alignItems: "center", gap: "6px" }}
        >
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        {[
          ["all", `All (${vendors.length})`],
          ["pending", `Pending (${pendingCount})`],
          ["needs_changes", "Needs changes"],
          ["approved", "Approved"],
          ["rejected", "Rejected"],
          ["suspended", "Suspended"],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`btn ${filter === key ? "btn-primary" : "btn-secondary"}`}
            style={{ fontSize: "12px", padding: "5px 12px" }}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="card" style={{ padding: "24px", textAlign: "center", color: "var(--muted)" }}>
          Loading vendor directory...
        </div>
      ) : filtered.length === 0 ? (
        <div className="card" style={{ padding: "24px", textAlign: "center", color: "var(--muted)" }}>
          No vendor listings match the selected filter.
        </div>
      ) : (
        <div style={{ display: "grid", gap: "12px" }}>
          {filtered.map((v) => (
            <div
              key={v.id}
              className="card"
              style={{
                padding: "16px",
                background: "#fff",
                border: "1px solid var(--line)",
                borderRadius: "10px",
                display: "grid",
                gap: "10px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: "12px",
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <strong style={{ fontSize: "15px" }}>{v.name}</strong>
                    <span className="pill" style={{ fontSize: "11px" }}>{v.category}</span>
                    <span className="pill" style={{ fontSize: "11px" }}>
                      App: {v.applicationStatus.replace("_", " ")}
                    </span>
                    <span className="pill" style={{ fontSize: "11px" }}>
                      Status: {v.status}
                    </span>
                    {v.verified && (
                      <span className="pill" style={{ fontSize: "11px", color: "#059669" }}>
                        Verified
                      </span>
                    )}
                    {v.boostStatus === "boosted" && (
                      <span className="pill" style={{ fontSize: "11px", color: "var(--teal)" }}>
                        Boosted
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: "12px", color: "var(--muted)", marginTop: "4px" }}>
                    <MapPin size={12} style={{ display: "inline", verticalAlign: "-2px" }} />{" "}
                    {v.area || "Addis Ababa"}
                    {v.startingPriceEtb
                      ? ` · From ETB ${v.startingPriceEtb.toLocaleString()}`
                      : v.priceRange
                      ? ` · ${v.priceRange}`
                      : ""}
                    {v.phone ? ` · ${v.phone}` : ""}
                    {v.email ? ` · ${v.email}` : ""}
                  </div>
                  {v.description && (
                    <p style={{ fontSize: "13px", margin: "6px 0 0", color: "var(--ink)" }}>
                      {v.description}
                    </p>
                  )}
                  {v.services?.length > 0 && (
                    <p style={{ fontSize: "12px", color: "var(--muted)", margin: "4px 0 0" }}>
                      Services: {v.services.join(", ")}
                    </p>
                  )}
                </div>

                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  {v.applicationStatus !== "approved" && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busyId === v.id}
                      style={{ fontSize: "12px", padding: "5px 10px" }}
                      onClick={() =>
                        updateVendorStatus(
                          v.id,
                          {
                            applicationStatus: "approved",
                            status: "active",
                            reviewNote: notes[v.id] ?? v.reviewNote ?? undefined,
                          },
                          `${v.name} approved and published.`
                        )
                      }
                    >
                      <CheckCircle2 size={13} /> Approve
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busyId === v.id}
                    style={{ fontSize: "12px", padding: "5px 10px" }}
                    onClick={() =>
                      updateVendorStatus(
                        v.id,
                        {
                          applicationStatus: "needs_changes",
                          reviewNote: notes[v.id] ?? v.reviewNote ?? "Please update your listing details.",
                        },
                        `Requested changes for ${v.name}.`
                      )
                    }
                  >
                    Request Changes
                  </button>
                  {v.applicationStatus !== "rejected" && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busyId === v.id}
                      style={{ fontSize: "12px", padding: "5px 10px", color: "#b91c1c" }}
                      onClick={() =>
                        updateVendorStatus(
                          v.id,
                          {
                            applicationStatus: "rejected",
                            reviewNote: notes[v.id] ?? v.reviewNote ?? undefined,
                          },
                          `${v.name} rejected.`
                        )
                      }
                    >
                      <XCircle size={13} /> Reject
                    </button>
                  )}
                  {v.applicationStatus === "approved" && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busyId === v.id}
                      style={{ fontSize: "12px", padding: "5px 10px" }}
                      onClick={() =>
                        updateVendorStatus(
                          v.id,
                          { status: v.status === "suspended" ? "active" : "suspended" },
                          `${v.name} ${v.status === "suspended" ? "reactivated" : "suspended"}.`
                        )
                      }
                    >
                      {v.status === "suspended" ? "Reactivate" : "Suspend"}
                    </button>
                  )}
                  {isSuperAdmin && (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busyId === `verify-${v.id}`}
                        style={{ fontSize: "12px", padding: "5px 10px" }}
                        onClick={() => toggleVerify(v)}
                      >
                        <ShieldCheck size={13} /> {v.verified ? "Unverify" : "Verify"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busyId === `boost-${v.id}`}
                        style={{ fontSize: "12px", padding: "5px 10px" }}
                        onClick={() => toggleBoost(v)}
                      >
                        <Sparkles size={13} /> {v.boostStatus === "boosted" ? "Unboost" : "Boost"}
                      </button>
                    </>
                  )}
                  {v.ownerId && (
                    <AdminResetLinkButton accountId={v.ownerId} accountLabel={v.name} />
                  )}
                </div>
              </div>

              <div style={{ display: "grid", gap: "8px" }}>
                <input
                  type="text"
                  className="field"
                  style={{ fontSize: "12px", padding: "6px 10px" }}
                  placeholder="Optional review note for vendor..."
                  value={notes[v.id] ?? v.reviewNote ?? ""}
                  onChange={(e) => setNotes((prev) => ({ ...prev, [v.id]: e.target.value }))}
                />
                {isSuperAdmin && (
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                    <span style={{ fontSize: "11px", color: "var(--muted)" }}>Overrides:</span>
                    <select
                      className="field"
                      style={{ width: "145px", fontSize: "11px", padding: "4px 6px" }}
                      value={overrides[v.id]?.commType ?? v.commissionTypeOverride ?? ""}
                      onChange={(e) =>
                        setOverrides((prev) => ({
                          ...prev,
                          [v.id]: {
                            commType: e.target.value,
                            commVal: prev[v.id]?.commVal ?? (v.commissionValueOverride != null ? String(v.commissionValueOverride) : ""),
                            floorPct: prev[v.id]?.floorPct ?? (v.minPriceFloorPctOverride != null ? String(v.minPriceFloorPctOverride) : ""),
                          },
                        }))
                      }
                    >
                      <option value="">Cut Type: Inherit</option>
                      <option value="percentage">Percentage (%)</option>
                      <option value="fixed">Fixed (ETB)</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      className="field"
                      style={{ width: "100px", fontSize: "11px", padding: "4px 6px" }}
                      placeholder="Cut val"
                      value={overrides[v.id]?.commVal ?? (v.commissionValueOverride != null ? String(v.commissionValueOverride) : "")}
                      onChange={(e) =>
                        setOverrides((prev) => ({
                          ...prev,
                          [v.id]: {
                            commType: prev[v.id]?.commType ?? v.commissionTypeOverride ?? "",
                            commVal: e.target.value,
                            floorPct: prev[v.id]?.floorPct ?? (v.minPriceFloorPctOverride != null ? String(v.minPriceFloorPctOverride) : ""),
                          },
                        }))
                      }
                    />
                    <input
                      type="number"
                      min={1}
                      max={100}
                      className="field"
                      style={{ width: "110px", fontSize: "11px", padding: "4px 6px" }}
                      placeholder="Floor % (70)"
                      value={overrides[v.id]?.floorPct ?? (v.minPriceFloorPctOverride != null ? String(v.minPriceFloorPctOverride) : "")}
                      onChange={(e) =>
                        setOverrides((prev) => ({
                          ...prev,
                          [v.id]: {
                            commType: prev[v.id]?.commType ?? v.commissionTypeOverride ?? "",
                            commVal: prev[v.id]?.commVal ?? (v.commissionValueOverride != null ? String(v.commissionValueOverride) : ""),
                            floorPct: e.target.value,
                          },
                        }))
                      }
                    />
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busyId === v.id}
                      style={{ fontSize: "11px", padding: "4px 8px" }}
                      onClick={() => {
                        const ov = overrides[v.id] ?? {
                          commType: v.commissionTypeOverride ?? "",
                          commVal: v.commissionValueOverride != null ? String(v.commissionValueOverride) : "",
                          floorPct: v.minPriceFloorPctOverride != null ? String(v.minPriceFloorPctOverride) : "",
                        };
                        updateVendorStatus(
                          v.id,
                          {
                            commissionTypeOverride: ov.commType || null,
                            commissionValueOverride: ov.commVal !== "" ? Number(ov.commVal) : null,
                            minPriceFloorPctOverride: ov.floorPct !== "" ? Number(ov.floorPct) : null,
                          },
                          `Updated pricing overrides for ${v.name}.`
                        );
                      }}
                    >
                      Save Overrides
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
