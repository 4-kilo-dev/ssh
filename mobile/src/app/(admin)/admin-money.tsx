import { useT } from "@/i18n";
import { useEffect, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { usePayments, useSubscriptions } from "@/features/admin/data";
import { PaymentsList, SubscriptionsList } from "@/features/admin/money";
import { AdminPage } from "@/ui/Admin";
import { Segmented } from "@/ui/Segmented";

type View = "payments" | "subscriptions";

/** Money: incoming payments to verify, and partner subscriptions. */
export default function AdminMoney() {
  const t = useT();
  const params = useLocalSearchParams<{ view?: View; at?: string }>();
  const [view, setView] = useState<View>(params.view === "subscriptions" ? "subscriptions" : "payments");
  useEffect(() => {
    if (params.view === "payments" || params.view === "subscriptions") setView(params.view);
  }, [params.view, params.at]);

  const payments = usePayments();
  const subscriptions = useSubscriptions();
  const toVerify = (payments.data ?? []).filter((p) => p.status === "pending_verification").length;

  return (
    <AdminPage title={t("money30")} tab query={view === "payments" ? payments : subscriptions}>
      <Segmented<View>
        value={view}
        onChange={setView}
        style={{ marginHorizontal: 0, marginBottom: 0 }}
        options={[
          { key: "payments", label: t("bdPayments"), count: toVerify },
          { key: "subscriptions", label: t("s_subscriptions") },
        ]}
      />
      {view === "payments" ? <PaymentsList /> : <SubscriptionsList />}
    </AdminPage>
  );
}
