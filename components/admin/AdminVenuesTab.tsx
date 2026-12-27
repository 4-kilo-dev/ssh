"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowRight, Building2, UserPlus } from "lucide-react";
import { AdminPhoneResetCard, AdminResetLinkButton } from "./AdminResetLinkButton";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import type { TabKey, VenueDirectoryItem } from "./types";

const VENUES_PAGE_SIZE = 50;

type ModeFilter = "all" | "concierge_managed" | "co_managed" | "self_managed";
type StatusFilter = "all" | "published" | "draft" | "archived";

interface AdminVenuesTabProps {
  accountRole?: string;
  venuesDirectory: VenueDirectoryItem[];
  venuesLoading: boolean;
  switchTab: (tab: TabKey) => void;
  onPrefetchTab?: (tab: TabKey) => void;
}

export const AdminVenuesTab = React.memo(function AdminVenuesTab({
  accountRole,
  venuesDirectory,
  venuesLoading,
  switchTab,
  onPrefetchTab,
}: AdminVenuesTabProps) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [modeFilter, setModeFilter] = useState<ModeFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const handle = window.setTimeout(() => {
      startTransition(() => {
        setDebouncedQuery(searchInput.trim().toLowerCase());
        setPage(1);
      });
    }, 150);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  const modeCounts = useMemo(() => {
    const counts = { all: venuesDirectory.length, concierge_managed: 0, co_managed: 0, self_managed: 0 };
    for (const v of venuesDirectory) {
      counts[v.managementMode] = (counts[v.managementMode] ?? 0) + 1;
    }
    return counts;
  }, [venuesDirectory]);

  const filteredVenues = useMemo(() => {
    return venuesDirectory.filter((v) => {
      if (modeFilter !== "all" && v.managementMode !== modeFilter) return false;
      if (statusFilter !== "all" && v.listingStatus !== statusFilter) return false;
      if (!debouncedQuery) return true;
      return (
        v.name.toLowerCase().includes(debouncedQuery) ||
        v.area.toLowerCase().includes(debouncedQuery) ||
        v.type.toLowerCase().includes(debouncedQuery)
      );
    });
  }, [venuesDirectory, modeFilter, statusFilter, debouncedQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredVenues.length / VENUES_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * VENUES_PAGE_SIZE;
  const visibleVenues = filteredVenues.slice(pageStart, pageStart + VENUES_PAGE_SIZE);

  const handleModeChange = (next: ModeFilter) => {
    startTransition(() => {
      setModeFilter(next);
      setPage(1);
    });
  };

  const handleStatusChange = (next: StatusFilter) => {
    startTransition(() => {
      setStatusFilter(next);
      setPage(1);
    });
  };

  return (
    <div className="adm-bento">
      {/* Header */}
      <div className="adm-header adm-reveal" style={{ "--stagger": 0 } as React.CSSProperties}>
        <div>
          <p className="adm-eyebrow">Directory &amp; Access</p>
          <h1 className="adm-title">Partner &amp; Concierge Venues</h1>
          <p className="adm-subtitle">
            Filter venues, open any Concierge or Co-Managed workspace, and issue secure one-time password reset links.
          </p>
        </div>

        <button
          type="button"
          onClick={() => switchTab("onboard")}
          onMouseEnter={() => onPrefetchTab?.("onboard")}
          onFocus={() => onPrefetchTab?.("onboard")}
          className="adm-action-btn is-primary"
        >
          <UserPlus size={14} />
          <span>Onboard Venue</span>
        </button>
      </div>

      {/* Main Directory Panel */}
      <section className="adm-panel adm-reveal" style={{ "--stagger": 1 } as React.CSSProperties}>
        <div className="adm-panel-head">
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <h2 className="adm-panel-title">
              <Building2 size={16} style={{ color: "var(--adm-accent)" }} />
              <span>All Venues ({filteredVenues.length})</span>
            </h2>

            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
              <div className="adm-toggle-group" role="tablist" aria-label="Filter by management mode">
                {([
                  { key: "all", label: "All", count: modeCounts.all },
                  { key: "concierge_managed", label: "Concierge Managed", count: modeCounts.concierge_managed },
                  { key: "co_managed", label: "Co-Managed", count: modeCounts.co_managed },
                  { key: "self_managed", label: "Self-Managed", count: modeCounts.self_managed },
                ] as const).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={modeFilter === item.key}
                    className={`adm-toggle-btn ${modeFilter === item.key ? "is-active" : ""}`}
                    onClick={() => handleModeChange(item.key)}
                  >
                    {item.label} <span className="adm-mono" style={{ opacity: 0.72 }}>{item.count}</span>
                  </button>
                ))}
              </div>

              <div className="adm-toggle-group" role="tablist" aria-label="Filter by listing status">
                {([
                  { key: "all", label: "Any Status" },
                  { key: "published", label: "Published" },
                  { key: "draft", label: "Draft" },
                  { key: "archived", label: "Archived" },
                ] as const).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={statusFilter === item.key}
                    className={`adm-toggle-btn ${statusFilter === item.key ? "is-active" : ""}`}
                    onClick={() => handleStatusChange(item.key)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="adm-table-toolbar">
            {venuesDirectory.length > 0 && (
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Filter venues by name or area…"
                aria-label="Filter venues"
                className="adm-table-search"
              />
            )}
          </div>
        </div>

        {venuesLoading && venuesDirectory.length === 0 ? (
          <LoadingSkeleton label="Loading venues…" rows={5} compact />
        ) : venuesDirectory.length === 0 ? (
          <div className="adm-empty-box">
            No venues onboarded yet. Start with Concierge or Partner onboarding.
          </div>
        ) : filteredVenues.length === 0 ? (
          <div className="adm-empty-box">
            No venues matched your current filters.
          </div>
        ) : (
          <>
            <div
              className="adm-table-scroll"
              style={{ opacity: isPending ? 0.72 : 1, transition: "opacity 160ms ease" }}
            >
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Venue</th>
                    <th>Management</th>
                    <th>Status</th>
                    <th className="is-num">Halls</th>
                    <th className="is-num">Starting Price</th>
                    <th className="is-num">Workspace</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleVenues.map((v) => {
                    const modeLabel =
                      v.managementMode === "concierge_managed"
                        ? "Concierge Managed"
                        : v.managementMode === "self_managed"
                        ? "Self-Managed"
                        : "Co-Managed";
                    const blockedForOps =
                      accountRole === "ops_admin" && v.managementMode === "self_managed";
                    const statusClass =
                      v.listingStatus === "published"
                        ? "adm-pill-success"
                        : v.listingStatus === "draft"
                        ? "adm-pill-warning"
                        : "adm-pill-neutral";

                    return (
                      <tr key={v.id}>
                        <td>
                          <strong style={{ color: "var(--adm-text)", fontWeight: 600 }}>
                            {v.name}
                          </strong>
                          <div style={{ fontSize: "11.5px", color: "var(--adm-muted)", marginTop: "2px" }}>
                            {v.area} · {v.type}
                            {!v.managerId ? " · Unassigned owner" : ""}
                          </div>
                        </td>
                        <td>
                          <span
                            className={`adm-pill ${
                              v.managementMode === "concierge_managed"
                                ? "adm-pill-accent"
                                : "adm-pill-neutral"
                            }`}
                          >
                            {modeLabel}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`adm-pill ${statusClass}`}
                            style={{ textTransform: "capitalize" }}
                          >
                            {v.listingStatus}
                          </span>
                        </td>
                        <td className="is-num adm-mono" style={{ fontWeight: 600 }}>
                          {v.hallCount ?? 0}
                        </td>
                        <td className="is-num adm-mono">
                          {(v.minPriceEtb ?? 0) > 0
                            ? `ETB ${Number(v.minPriceEtb).toLocaleString()}`
                            : "Not priced"}
                        </td>
                        <td className="is-num">
                          <div
                            style={{
                              display: "inline-flex",
                              gap: "6px",
                              alignItems: "center",
                              flexWrap: "wrap",
                              justifyContent: "flex-end",
                            }}
                          >
                            {v.managerId && (
                              <AdminResetLinkButton accountId={v.managerId} accountLabel={v.name} />
                            )}
                            {blockedForOps ? (
                              <span style={{ fontSize: "11.5px", color: "var(--adm-muted)" }}>
                                Self-Managed Locked
                              </span>
                            ) : (
                              <Link
                                href={`/manager/venue?venueId=${v.id}`}
                                className="adm-action-btn"
                                style={{ fontSize: "11.5px", padding: "5px 11px" }}
                              >
                                <span>Open Workspace</span>
                                <ArrowRight size={12} />
                              </Link>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {filteredVenues.length > VENUES_PAGE_SIZE && (
              <div className="adm-pagination" aria-label="Venues pagination">
                <span className="adm-mono">
                  Showing {pageStart + 1}–{Math.min(pageStart + VENUES_PAGE_SIZE, filteredVenues.length)} of{" "}
                  {filteredVenues.length} venues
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
          </>
        )}
      </section>

      {/* Account Password Reset Assistance */}
      <div className="adm-reveal" style={{ "--stagger": 2 } as React.CSSProperties}>
        <AdminPhoneResetCard />
      </div>
    </div>
  );
});
