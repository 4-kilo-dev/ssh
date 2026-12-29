import { useT } from "@/i18n";
import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { customerApi, etb } from "@/api/customer";
import { useAuth } from "@/auth/AuthProvider";
import { CustomerPage } from "@/features/CustomerPage";
import { SaveButton } from "@/features/SaveButton";
import { Card, layout } from "@/ui/Layout";
import { Field } from "@/ui/Field";
import { Text } from "@/ui/Text";
import { EmptyState, ErrorView, LoadingView } from "@/ui/States";

export default function SavedScreen() {
  const t = useT();
  const { account } = useAuth();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const q = useQuery({ queryKey: ["saved", account?.id], queryFn: customerApi.saved, enabled: Boolean(account) });
  const matches = (item: { name: string; area: string | null }) => `${item.name} ${item.area ?? ""}`.toLowerCase().includes(search.toLowerCase());
  const venues = q.data?.venueItems.filter(matches) ?? [];
  const vendors = q.data?.vendorItems.filter(matches) ?? [];
  return <CustomerPage title={t("s_saved_places")} refresh={q.refetch}>
    {q.isPending ? <LoadingView /> : q.isError ? <ErrorView error={q.error} onRetry={q.refetch} /> : <>
      <Field label={t("s_search_saved_places")} value={search} onChangeText={setSearch} placeholder={t("s_name_or_area")} />
      {!venues.length && !vendors.length ? <EmptyState icon="heart-outline" title={search ? "No matching places" : "Your shortlist starts here"} body={t("s_save_venues_and_vendors_from_their_p")} actionLabel={t("s_explore_venues")} onAction={() => router.push("/(customer)")} /> : null}
      {venues.length ? <Text variant="heading">{t("s_venues")}</Text> : null}
      {venues.map((v) => <Card key={v.id} onPress={() => router.push(`/venue/${v.id}`)}><View style={layout.row}><View style={layout.flex}><Text variant="heading">{v.name}</Text><Text>{v.area}</Text>{v.startingPriceEtb ? <Text>From {etb(v.startingPriceEtb)}</Text> : null}</View><SaveButton type="venue" id={v.id} /></View></Card>)}
      {vendors.length ? <Text variant="heading">{t("tabVendors")}</Text> : null}
      {vendors.map((v) => <Card key={v.id} onPress={() => router.push(`/vendor/${v.id}`)}><View style={layout.row}><View style={layout.flex}><Text variant="heading">{v.name}</Text><Text>{v.category} · {v.area}</Text></View><SaveButton type="vendor" id={v.id} /></View></Card>)}
    </>}
  </CustomerPage>;
}
