"use client";

import React, { Suspense } from "react";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import type {
  Account,
  AuditLogItem,
  OpsMetrics,
  OverviewData,
  SuperAdminMetrics,
  SupportTicketItem,
  TabKey,
  VenueDirectoryItem,
} from "./types";
import { AdminActivitySplit } from "./overview/AdminActivitySplit";
import { AdminMetricsBento } from "./overview/AdminMetricsBento";

interface AdminOverviewTabProps {
  account?: Account | null;
  isSuperAdmin: boolean;
  overview: OverviewData | null;
  superAdminMetrics: SuperAdminMetrics | null;
  opsMetrics: OpsMetrics | null;
  venuesDirectory?: VenueDirectoryItem[];
  venuesLoading?: boolean;
  tickets: SupportTicketItem[];
  ticketsLoading: boolean;
  ticketsError: boolean;
  auditLogs: AuditLogItem[];
  auditLoading: boolean;
  auditError: boolean;
  updatingTicketId: string | null;
  switchTab: (tab: TabKey) => void;
  onPrefetchTab?: (tab: TabKey) => void;
  onUpdateTicket: (ticketId: string, newStatus: "open" | "in_progress" | "resolved") => void;
}

export function AdminOverviewTab({
  isSuperAdmin,
  overview,
  superAdminMetrics,
  opsMetrics,
  tickets,
  ticketsLoading,
  ticketsError,
  auditLogs,
  auditLoading,
  auditError,
  updatingTicketId,
  switchTab,
  onPrefetchTab,
  onUpdateTicket,
}: AdminOverviewTabProps) {
  return (
    <div className="adm-bento adm-overview-stack">
      <div className="adm-overview-metrics">
        <Suspense fallback={<LoadingSkeleton label="Loading metrics…" rows={3} compact />}>
          <AdminMetricsBento
            isSuperAdmin={isSuperAdmin}
            overview={overview}
            superAdminMetrics={superAdminMetrics}
            opsMetrics={opsMetrics}
            switchTab={switchTab}
            onPrefetchTab={onPrefetchTab}
          />
        </Suspense>
      </div>

      <div className="adm-overview-activity">
        <Suspense fallback={<LoadingSkeleton label="Loading activity…" rows={3} compact />}>
          <AdminActivitySplit
            isSuperAdmin={isSuperAdmin}
            overview={overview}
            tickets={tickets}
            ticketsLoading={ticketsLoading}
            ticketsError={ticketsError}
            auditLogs={auditLogs}
            auditLoading={auditLoading}
            auditError={auditError}
            updatingTicketId={updatingTicketId}
            switchTab={switchTab}
            onPrefetchTab={onPrefetchTab}
            onUpdateTicket={onUpdateTicket}
          />
        </Suspense>
      </div>
    </div>
  );
}
