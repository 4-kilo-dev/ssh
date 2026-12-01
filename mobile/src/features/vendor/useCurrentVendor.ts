import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMyVendors } from "@/api/queries";
import { useAuth } from "@/auth/AuthProvider";

/**
 * The vendor business the signed-in vendor is working on. Most vendors have
 * one; when there are several, the choice is shared by the Business, Inquiries
 * and Billing tabs (kept in the query cache, like useManagedVenues).
 */
export function useCurrentVendor() {
  const { account } = useAuth();
  const client = useQueryClient();
  const mine = useMyVendors();
  const selectionKey = ["vendorSelection", account?.id];
  const selection = useQuery({ queryKey: selectionKey, queryFn: () => null as string | null, initialData: null, enabled: false });
  const vendors = mine.data ?? [];
  const vendor = vendors.find((v) => v.id === selection.data) ?? vendors[0];
  return { mine, vendors, vendor, select: (id: string) => client.setQueryData(selectionKey, id) };
}
