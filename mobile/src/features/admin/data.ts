import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { adminApi, type MetricGroup, type MetricValue } from "@/api/admin";
import { adminKeys, useSuperAdmin } from "@/ui/Admin";

/** Admin lists. Detail screens read the same cached lists, so opening an item is instant. */
export const useOverview = () => useQuery({ queryKey: adminKeys("overview"), queryFn: adminApi.overview });
export const usePayments = () => useQuery({ queryKey: adminKeys("payments"), queryFn: adminApi.payments });
export const usePayouts = () => useQuery({ queryKey: adminKeys("payouts"), queryFn: adminApi.payouts });
export const useAdminVenues = (enabled = true) => useQuery({ queryKey: adminKeys("venues"), queryFn: adminApi.venues, enabled });
export const useAdminVendors = () => useQuery({ queryKey: adminKeys("vendors"), queryFn: adminApi.vendors });
export const useSubscriptions = () => useQuery({ queryKey: adminKeys("subscriptions"), queryFn: adminApi.subscriptions });
export const useStatements = () => useQuery({ queryKey: adminKeys("statements"), queryFn: adminApi.statements });
export function useTickets() {
  const superAdmin = useSuperAdmin();
  return useQuery({ queryKey: adminKeys("tickets", "all"), queryFn: () => adminApi.tickets(), enabled: superAdmin });
}

export type DetailKind = "payment" | "payout" | "venue" | "vendor" | "ticket" | "subscription" | "statement";

export function useOpenDetail() {
  const router = useRouter();
  return (kind: DetailKind, id: string) => router.push({ pathname: "/admin-detail/[kind]/[id]", params: { kind, id } });
}

/** Reads a number from the loosely typed overview payload, e.g. num(m, "queues.pendingPaymentsCount"). */
export function num(group: MetricGroup | null | undefined, path: string): number {
  let value: MetricValue | undefined = group ?? null;
  for (const key of path.split(".")) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return 0;
    value = (value as MetricGroup)[key];
  }
  return typeof value === "number" ? value : 0;
}

export const match = (query: string, ...values: (string | null | undefined)[]) =>
  values.join(" ").toLowerCase().includes(query.trim().toLowerCase());
