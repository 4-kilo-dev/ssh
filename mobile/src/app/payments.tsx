import { useT } from "@/i18n";
import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { customerApi } from "@/api/customer";
import { useAuth } from "@/auth/AuthProvider";
import { CustomerPage } from "@/features/CustomerPage";
import { PaymentRecord } from "@/features/PaymentRecord";
import { Chip } from "@/ui/Chip";
import { layout } from "@/ui/Layout";
import { EmptyState, ErrorView, LoadingView } from "@/ui/States";

export default function PaymentsScreen() {
  const t = useT();
  const { account } = useAuth();
  const router = useRouter();
  const [filter, setFilter] = useState("all");
  const q = useQuery({ queryKey: ["payments", account?.id], queryFn: customerApi.payments, enabled: Boolean(account) });
  const records = q.data?.filter((p) => filter === "all" || p.status === filter) ?? [];
  return <CustomerPage title={t("paymentHistory")} refresh={q.refetch}>
    <View style={layout.wrap}>{[["all", "All"], ["pending_verification", "Pending"], ["succeeded", "Verified"], ["rejected", "Rejected"]].map(([id, label]) => <Chip key={id} label={label} selected={filter === id} onPress={() => setFilter(id)} />)}</View>
    {q.isPending ? <LoadingView /> : q.isError ? <ErrorView error={q.error} onRetry={q.refetch} /> : records.length ? records.map((p) => <PaymentRecord key={p.id} payment={p} />) : <EmptyState icon="receipt-outline" title={t("s_no_payment_records")} body={t("s_submitted_transfer_references_and_th")} actionLabel={t("bookingsTitle")} onAction={() => router.push("/(customer)/bookings")} />}
  </CustomerPage>;
}
