import { useLocalSearchParams } from "expo-router";
import type { DetailKind } from "@/features/admin/data";
import { PaymentDetail, PayoutDetail, StatementDetail, SubscriptionDetail } from "@/features/admin/money";
import { VendorDetail, VenueDetail } from "@/features/admin/partners";
import { TicketDetail } from "@/features/admin/tickets";
import { AdminPage } from "@/ui/Admin";
import { Notice } from "@/ui/Layout";

const SCREENS: Record<DetailKind, (props: { id: string }) => React.ReactElement> = {
  payment: PaymentDetail,
  payout: PayoutDetail,
  venue: VenueDetail,
  vendor: VendorDetail,
  ticket: TicketDetail,
  subscription: SubscriptionDetail,
  statement: StatementDetail,
};

/** One route for every admin item: /admin-detail/<kind>/<id>. */
export default function AdminDetail() {
  const { kind, id } = useLocalSearchParams<{ kind: DetailKind; id: string }>();
  const Screen = SCREENS[kind];
  if (!Screen || !id) {
    return (
      <AdminPage title="Not found">
        <Notice tone="warning">This item could not be opened.</Notice>
      </AdminPage>
    );
  }
  return <Screen id={id} />;
}
