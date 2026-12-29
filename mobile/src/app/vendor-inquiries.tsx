import { useT } from "@/i18n";
import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { customerApi, humanize } from "@/api/customer";
import { useAuth } from "@/auth/AuthProvider";
import { CustomerPage } from "@/features/CustomerPage";
import { Card, layout } from "@/ui/Layout";
import { Text } from "@/ui/Text";
import { Chip } from "@/ui/Chip";
import { Button } from "@/ui/Button";
import { EmptyState, ErrorView, LoadingView } from "@/ui/States";

export default function VendorInquiriesScreen() {
  const t = useT();
  const { account } = useAuth();
  const router = useRouter();
  const [status, setStatus] = useState("all");
  const q = useQuery({ queryKey: ["vendorInquiries", account?.id], queryFn: customerApi.inquiries, enabled: Boolean(account) });
  const rows = q.data?.filter((x) => status === "all" || x.status === status) ?? [];
  return <CustomerPage title={t("progressInquiries")} refresh={q.refetch}>
    <View style={layout.wrap}>{["all", "new", "responded", "confirmed", "declined"].map((s) => <Chip key={s} label={humanize(s)} selected={status === s} onPress={() => setStatus(s)} />)}</View>
    <Button title={t("s_venue_conversations")} variant="secondary" onPress={() => router.push("/(customer)/chats")} />
    {q.isPending ? <LoadingView /> : q.isError ? <ErrorView error={q.error} onRetry={q.refetch} /> : rows.length ? rows.map((i) => <Card key={i.id} onPress={() => router.push(`/vendor-inquiry/${i.id}`)}><Text variant="heading">{i.vendorName}</Text><Text>{i.vendorCategory} · {humanize(i.status)}</Text><Text numberOfLines={2}>{i.response || i.detail}</Text><Text variant="caption">{i.eventDate || new Date(i.createdAt).toLocaleDateString()}</Text></Card>) : <EmptyState icon="chatbubbles-outline" title={t("s_no_inquiries_yet")} body={t("s_contact_a_vendor_from_their_profile")} actionLabel={t("s_find_vendors")} onAction={() => router.push("/(customer)/vendors")} />}
  </CustomerPage>;
}
