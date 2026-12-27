"use client";

import React, { createContext, useCallback, useContext, useMemo, useState } from "react";

export interface ManagerWorkspaceMeta {
  venueId: string | null;
  venueName: string | null;
  venueArea: string | null;
  memberRole: "owner" | "manager" | "receptionist" | null;
  canViewFinancials: boolean;
  badges: {
    pendingRequests: number;
    unreadInquiries: number;
  };
}

const DEFAULT_META: ManagerWorkspaceMeta = {
  venueId: null,
  venueName: null,
  venueArea: null,
  memberRole: null,
  canViewFinancials: true,
  badges: {
    pendingRequests: 0,
    unreadInquiries: 0,
  },
};

interface ManagerWorkspaceContextValue {
  meta: ManagerWorkspaceMeta;
  setMeta: (next: ManagerWorkspaceMeta) => void;
  resetMeta: () => void;
}

const ManagerWorkspaceContext = createContext<ManagerWorkspaceContextValue>({
  meta: DEFAULT_META,
  setMeta: () => {},
  resetMeta: () => {},
});

export function ManagerWorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [meta, setMetaState] = useState<ManagerWorkspaceMeta>(DEFAULT_META);

  const setMeta = useCallback((next: ManagerWorkspaceMeta) => {
    setMetaState((prev) => {
      if (
        prev.venueId === next.venueId &&
        prev.venueName === next.venueName &&
        prev.venueArea === next.venueArea &&
        prev.memberRole === next.memberRole &&
        prev.canViewFinancials === next.canViewFinancials &&
        prev.badges.pendingRequests === next.badges.pendingRequests &&
        prev.badges.unreadInquiries === next.badges.unreadInquiries
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  const resetMeta = useCallback(() => {
    setMetaState(DEFAULT_META);
  }, []);

  const value = useMemo(
    () => ({ meta, setMeta, resetMeta }),
    [meta, setMeta, resetMeta]
  );

  return (
    <ManagerWorkspaceContext.Provider value={value}>
      {children}
    </ManagerWorkspaceContext.Provider>
  );
}

export function useManagerWorkspaceMeta() {
  return useContext(ManagerWorkspaceContext);
}
