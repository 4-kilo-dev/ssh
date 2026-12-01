import { useEffect, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { usePayments, usePayouts, useStatements } from "@/features/admin/data";
import { FeesList, PaymentsList, PayoutsList } from "@/features/admin/money";
import { AdminPage } from "@/ui/Admin";
import { Segmented } from "@/ui/Segmented";

type View = "payments" | "payouts" | "fees";

/** Money: incoming payments to verify, payouts to venues, partner fees. */
export default function AdminMoney() {
  const params = useLocalSearchParams<{ view?: View; at?: string }>();
  const [view, setView] = useState<View>(params.view ?? "payments");
  useEffect(() => {
    if (params.view) setView(params.view);
  }, [params.view, params.at]);

  const payments = usePayments();
  const payouts = usePayouts();
  const statements = useStatements();
  const query = view === "payments" ? payments : view === "payouts" ? payouts : statements;
  const toVerify = (payments.data ?? []).filter((p) => p.status === "pending_verification").length;
  const due = (payouts.data ?? []).filter((p) => p.status === "pending_payout").length;

  return (
    <AdminPage title="Money" tab query={query}>
      <Segmented<View>
        value={view}
        onChange={setView}
        style={{ marginHorizontal: 0, marginBottom: 0 }}
        options={[
          { key: "payments", label: "Payments", count: toVerify },
          { key: "payouts", label: "Payouts", count: due },
          { key: "fees", label: "Fees" },
        ]}
      />
      {view === "payments" ? <PaymentsList /> : view === "payouts" ? <PayoutsList /> : <FeesList />}
    </AdminPage>
  );
}
