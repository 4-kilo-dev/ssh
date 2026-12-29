import { useT } from "@/i18n";
import { useLocalSearchParams } from "expo-router";
import type { DetailKind } from "@/features/admin/data";
import { PaymentDetail, SubscriptionDetail } from "@/features/admin/money";
import { VendorDetail, VenueDetail } from "@/features/admin/partners";
import { TicketDetail } from "@/features/admin/tickets";
import { AdminPage } from "@/ui/Admin";
import { Notice } from "@/ui/Layout";

const SCREENS: Record<DetailKind, (props: { id: string }) => React.ReactElement> = {
  payment: PaymentDetail,
  venue: VenueDetail,
  vendor: VendorDetail,
  ticket: TicketDetail,
  subscription: SubscriptionDetail,
};

/** One route for every admin item: /admin-detail/<kind>/<id>. */
export default function AdminDetail() {
  const t = useT();
  const { kind, id } = useLocalSearchParams<{ kind: DetailKind; id: string }>();
  const Screen = SCREENS[kind];
  if (!Screen || !id) {
    return (
      <AdminPage title={t("s_not_found")}>
        <Notice tone="warning">{t("s_this_item_could_not_be_opened")}</Notice>
      </AdminPage>
    );
  }
  return <Screen id={id} />;
}
