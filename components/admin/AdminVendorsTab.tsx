"use client";

import React, { useCallback, useEffect, useMemo, useState, useTransition } from "react";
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
import { LoadingSkeleton } from "@/components/LoadingSkeleton";

const VENDORS_PAGE_SIZE = 50;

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
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [isPending, startTransition] = useTransition();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [overrides, setOverrides] = useState<
    Record<string, { commType: string; commVal: string; floorPct: string }>
  >({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadVendors = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch("/api/vendors?includeAll=true&limit=200");
        if (res.ok) {
          const data = await res.json();
          setVendors(Array.isArray(data.vendors) ? data.vendors : []);
        }
      } catch {
        if (!silent) {
          onStatusMessage({ type: "error", text: "Unable to load vendor applications." });
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [onStatusMessage]
  );

  useEffect(() => {
    loadVendors(false);
  }, [loadVendors]);

  useRealtimeSubscription(["vendors", "admin", "credits"], () => {
    loadVendors(true);
  });

  useEffect(() => {
    const handle = window.setTimeout(() => {
      startTransition(() => {
        setDebouncedQuery(searchInput.trim().toLowerCase());
        setPage(1);
      });
    }, 150);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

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
      await loadVendors(true);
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
      await loadVendors(true);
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
      await loadVendors(true);
    } catch (err) {
      onStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update boost",
      });
    } finally {
      setBusyId(null);
    }
  };

  const counts = useMemo(() => {
    const c = {
      all: vendors.length,
      pending: 0,
      needs_changes: 0,
      approved: 0,
      rejected: 0,
      suspended: 0,
    };
    for (const v of vendors) {
      if (v.status === "suspended") c.suspended += 1;
      if (v.applicationStatus in c) {
        c[v.applicationStatus as keyof typeof c] += 1;
      }
    }
    return c;
  }, [vendors]);

  const filtered = useMemo(() => {
    return vendors.filter((v) => {
      if (filter === "suspended" && v.status !== "suspended") return false;
      if (filter !== "all" && filter !== "suspended" && v.applicationStatus !== filter) return false;
      if (!debouncedQuery) return true;
      return (
        v.name.toLowerCase().includes(debouncedQuery) ||
        v.category.toLowerCase().includes(debouncedQuery) ||
        (v.area || "").toLowerCase().includes(debouncedQuery) ||
        (v.phone || "").toLowerCase().includes(debouncedQuery)
      );
    });
  }, [vendors, filter, debouncedQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / VENDORS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * VENDORS_PAGE_SIZE;
  const visibleVendors = filtered.slice(pageStart, pageStart + VENDORS_PAGE_SIZE);

  const handleFilterChange = (next: string) => {
    startTransition(() => {
      setFilter(next);
      setPage(1);
    });
  };

  return (
    <div className="adm-bento">
      <div className="adm-header adm-reveal" style={{ "--stagger": 0 } as React.CSSProperties}>
        <div>
          <p className="adm-eyebrow">Partner Applications</p>
          <h1 className="adm-title">Vendors &amp; Applications</h1>
          <p className="adm-subtitle">
            Review vendor applications, manage public visibility, and grant verification or boost placement.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadVendors(false)}
          disabled={loading}
          className="adm-action-btn"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      <section className="adm-panel adm-reveal" style={{ "--stagger": 1 } as React.CSSProperties}>
        <div className="adm-panel-head">
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <h2 className="adm-panel-title">
              <Sparkles size={16} style={{ color: "var(--adm-accent)" }} />
              <span>All Vendors ({filtered.length})</span>
            </h2>

            <div className="adm-toggle-group" role="tablist" aria-label="Filter vendor applications" style={{ flexWrap: "wrap" }}>
              {[
                { key: "all", label: "All", count: counts.all },
                { key: "pending", label: "Pending", count: counts.pending },
                { key: "needs_changes", label: "Needs Changes", count: counts.needs_changes },
                { key: "approved", label: "Approved", count: counts.approved },
                { key: "rejected", label: "Rejected", count: counts.rejected },
                { key: "suspended", label: "Suspended", count: counts.suspended },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={filter === item.key}
                  className={`adm-toggle-btn ${filter === item.key ? "is-active" : ""}`}
                  onClick={() => handleFilterChange(item.key)}
                >
                  {item.label} <span className="adm-mono" style={{ opacity: 0.72 }}>{item.count}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="adm-table-toolbar">
            {vendors.length > 0 && (
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Filter vendors by name, category, or area…"
                aria-label="Filter vendors"
                className="adm-table-search"
              />
            )}
          </div>
        </div>

        {loading && vendors.length === 0 ? (
          <LoadingSkeleton label="Loading vendor directory…" rows={4} compact />
        ) : filtered.length === 0 ? (
          <div className="adm-empty-box">
            No vendor listings match your current filters.
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gap: "12px",
              opacity: isPending ? 0.72 : 1,
              transition: "opacity 160ms ease",
            }}
          >
            {visibleVendors.map((v) => {
              const appTone =
                v.applicationStatus === "approved"
                  ? "adm-pill-success"
                  : v.applicationStatus === "pending"
                  ? "adm-pill-warning"
                  : v.applicationStatus === "rejected"
                  ? "adm-pill-danger"
                  : "adm-pill-info";
              const statusTone =
                v.status === "active"
                  ? "adm-pill-success"
                  : v.status === "suspended"
                  ? "adm-pill-danger"
                  : "adm-pill-neutral";

              return (
                <article key={v.id} className="adm-entity-card">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: "12px",
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <strong style={{ fontSize: "15px", color: "var(--adm-text)" }}>
                          {v.name}
                        </strong>
                        <span className="adm-pill adm-pill-neutral">{v.category}</span>
                        <span className={`adm-pill ${appTone}`} style={{ textTransform: "capitalize" }}>
                          {v.applicationStatus.replace("_", " ")}
                        </span>
                        <span className={`adm-pill ${statusTone}`} style={{ textTransform: "capitalize" }}>
                          {v.status}
                        </span>
                        {v.verified && <span className="adm-pill adm-pill-success">Verified</span>}
                        {v.boostStatus === "boosted" && <span className="adm-pill adm-pill-accent">Boosted</span>}
                      </div>

                      <div
                        style={{
                          fontSize: "12px",
                          color: "var(--adm-muted)",
                          marginTop: "6px",
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                          flexWrap: "wrap",
                        }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                          <MapPin size={12} />
                          {v.area || "Addis Ababa"}
                        </span>
                        {v.startingPriceEtb ? (
                          <span className="adm-mono">· From ETB {v.startingPriceEtb.toLocaleString()}</span>
                        ) : v.priceRange ? (
                          <span>· {v.priceRange}</span>
                        ) : null}
                        {v.phone && <span className="adm-mono">· {v.phone}</span>}
                        {v.email && <span>· {v.email}</span>}
                      </div>

                      {v.description && (
                        <p style={{ fontSize: "13px", margin: "8px 0 0", color: "var(--adm-text)", lineHeight: 1.45 }}>
                          {v.description}
                        </p>
                      )}
                      {v.services?.length > 0 && (
                        <p style={{ fontSize: "12px", color: "var(--adm-muted)", margin: "4px 0 0" }}>
                          Services: {v.services.join(", ")}
                        </p>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                      {v.applicationStatus !== "approved" && (
                        <button
                          type="button"
                          className="adm-action-btn is-primary"
                          disabled={busyId === v.id}
                          style={{ fontSize: "11.5px", padding: "5px 11px" }}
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
                          <CheckCircle2 size={13} />
                          <span>Approve</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="adm-action-btn"
                        disabled={busyId === v.id}
                        style={{ fontSize: "11.5px", padding: "5px 11px" }}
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
                          className="adm-action-btn is-danger"
                          disabled={busyId === v.id}
                          style={{ fontSize: "11.5px", padding: "5px 11px" }}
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
                          <XCircle size={13} />
                          <span>Reject</span>
                        </button>
                      )}
                      {v.applicationStatus === "approved" && (
                        <button
                          type="button"
                          className="adm-action-btn"
                          disabled={busyId === v.id}
                          style={{ fontSize: "11.5px", padding: "5px 11px" }}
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
                            className="adm-action-btn"
                            disabled={busyId === `verify-${v.id}`}
                            style={{ fontSize: "11.5px", padding: "5px 11px" }}
                            onClick={() => toggleVerify(v)}
                          >
                            <ShieldCheck size={13} />
                            <span>{v.verified ? "Unverify" : "Verify"}</span>
                          </button>
                          <button
                            type="button"
                            className="adm-action-btn"
                            disabled={busyId === `boost-${v.id}`}
                            style={{ fontSize: "11.5px", padding: "5px 11px" }}
                            onClick={() => toggleBoost(v)}
                          >
                            <Sparkles size={13} />
                            <span>{v.boostStatus === "boosted" ? "Unboost" : "Boost"}</span>
                          </button>
                        </>
                      )}
                      {v.ownerId && (
                        <AdminResetLinkButton accountId={v.ownerId} accountLabel={v.name} />
                      )}
                    </div>
                  </div>

                  <input
                    type="text"
                    className="adm-field"
                    style={{ fontSize: "12.5px", padding: "8px 12px" }}
                    placeholder="Optional review note for vendor…"
                    value={notes[v.id] ?? v.reviewNote ?? ""}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [v.id]: e.target.value }))}
                  />

                  {isSuperAdmin && (
                    <div className="adm-override-row">
                      <div style={{ minWidth: "170px" }}>
                        <label className="adm-label" htmlFor={`comm-type-${v.id}`}>
                          Commission Type
                        </label>
                        <select
                          id={`comm-type-${v.id}`}
                          className="adm-select"
                          style={{ padding: "7px 10px", fontSize: "12px" }}
                          value={overrides[v.id]?.commType ?? v.commissionTypeOverride ?? ""}
                          onChange={(e) =>
                            setOverrides((prev) => ({
                              ...prev,
                              [v.id]: {
                                commType: e.target.value,
                                commVal:
                                  prev[v.id]?.commVal ??
                                  (v.commissionValueOverride != null ? String(v.commissionValueOverride) : ""),
                                floorPct:
                                  prev[v.id]?.floorPct ??
                                  (v.minPriceFloorPctOverride != null ? String(v.minPriceFloorPctOverride) : ""),
                              },
                            }))
                          }
                        >
                          <option value="">Inherit default</option>
                          <option value="percentage">Percentage (%)</option>
                          <option value="fixed">Fixed amount (ETB)</option>
                        </select>
                      </div>

                      <div style={{ width: "145px" }}>
                        <label className="adm-label" htmlFor={`comm-val-${v.id}`}>
                          Commission Value
                        </label>
                        <input
                          id={`comm-val-${v.id}`}
                          type="number"
                          min={0}
                          className="adm-field adm-mono"
                          style={{ padding: "7px 10px", fontSize: "12px" }}
                          placeholder="Default"
                          value={
                            overrides[v.id]?.commVal ??
                            (v.commissionValueOverride != null ? String(v.commissionValueOverride) : "")
                          }
                          onChange={(e) =>
                            setOverrides((prev) => ({
                              ...prev,
                              [v.id]: {
                                commType: prev[v.id]?.commType ?? v.commissionTypeOverride ?? "",
                                commVal: e.target.value,
                                floorPct:
                                  prev[v.id]?.floorPct ??
                                  (v.minPriceFloorPctOverride != null ? String(v.minPriceFloorPctOverride) : ""),
                              },
                            }))
                          }
                        />
                      </div>

                      <div style={{ width: "175px" }}>
                        <label className="adm-label" htmlFor={`floor-${v.id}`}>
                          Minimum Price Floor (%)
                        </label>
                        <input
                          id={`floor-${v.id}`}
                          type="number"
                          min={1}
                          max={100}
                          className="adm-field adm-mono"
                          style={{ padding: "7px 10px", fontSize: "12px" }}
                          placeholder="Default (70)"
                          value={
                            overrides[v.id]?.floorPct ??
                            (v.minPriceFloorPctOverride != null ? String(v.minPriceFloorPctOverride) : "")
                          }
                          onChange={(e) =>
                            setOverrides((prev) => ({
                              ...prev,
                              [v.id]: {
                                commType: prev[v.id]?.commType ?? v.commissionTypeOverride ?? "",
                                commVal:
                                  prev[v.id]?.commVal ??
                                  (v.commissionValueOverride != null ? String(v.commissionValueOverride) : ""),
                                floorPct: e.target.value,
                              },
                            }))
                          }
                        />
                      </div>

                      <button
                        type="button"
                        className="adm-action-btn"
                        disabled={busyId === v.id}
                        style={{ padding: "7px 13px", fontSize: "12px" }}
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
                </article>
              );
            })}
          </div>
        )}

        {filtered.length > VENDORS_PAGE_SIZE && (
          <div className="adm-pagination" aria-label="Vendors pagination">
            <span className="adm-mono">
              Showing {pageStart + 1}–{Math.min(pageStart + VENDORS_PAGE_SIZE, filtered.length)} of{" "}
              {filtered.length} vendors
            </span>
            <div style={{ display: "inline-flex", gap: "8px", alignItems: "center" }}>
              <button
                type="button"
                className="adm-action-btn"
                style={{ fontSize: "11.5px", padding: "5px 12px" }}
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="adm-mono">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                className="adm-action-btn"
                style={{ fontSize: "11.5px", padding: "5px 12px" }}
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
