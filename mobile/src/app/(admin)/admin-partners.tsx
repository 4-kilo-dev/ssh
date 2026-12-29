import { useT } from "@/i18n";
import { useLocalSearchParams } from "expo-router";
import { useAdminVendors, useAdminVenues } from "@/features/admin/data";
import { PartnersList, type PartnerView } from "@/features/admin/partners";
import { AdminPage } from "@/ui/Admin";

export default function AdminPartners() {
  const t = useT();
  const { view, filter, at } = useLocalSearchParams<{ view?: PartnerView; filter?: string; at?: string }>();
  const venues = useAdminVenues();
  const vendors = useAdminVendors();
  return (
    <AdminPage title={t("s_partners")} tab query={view === "vendors" ? vendors : venues}>
      {/* Remount when Today opens a specific filter. */}
      <PartnersList key={`${view}:${filter}:${at}`} initialView={view} initialFilter={filter} />
    </AdminPage>
  );
}
