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
  const { account } = useAuth();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const q = useQuery({ queryKey: ["saved", account?.id], queryFn: customerApi.saved, enabled: Boolean(account) });
  const matches = (item: { name: string; area: string | null }) => `${item.name} ${item.area ?? ""}`.toLowerCase().includes(search.toLowerCase());
  const venues = q.data?.venueItems.filter(matches) ?? [];
  const vendors = q.data?.vendorItems.filter(matches) ?? [];
  return <CustomerPage title="Saved places" refresh={q.refetch}>
    {q.isPending ? <LoadingView /> : q.isError ? <ErrorView error={q.error} onRetry={q.refetch} /> : <>
      <Field label="Search saved places" value={search} onChangeText={setSearch} placeholder="Name or area" />
      {!venues.length && !vendors.length ? <EmptyState icon="heart-outline" title={search ? "No matching places" : "Your shortlist starts here"} body="Save venues and vendors from their profiles. Your saved list is shared with the website." actionLabel="Explore venues" onAction={() => router.push("/(customer)")} /> : null}
      {venues.length ? <Text variant="heading">Venues</Text> : null}
      {venues.map((v) => <Card key={v.id} onPress={() => router.push(`/venue/${v.id}`)}><View style={layout.row}><View style={layout.flex}><Text variant="heading">{v.name}</Text><Text>{v.area}</Text>{v.startingPriceEtb ? <Text>From {etb(v.startingPriceEtb)}</Text> : null}</View><SaveButton type="venue" id={v.id} /></View></Card>)}
      {vendors.length ? <Text variant="heading">Vendors</Text> : null}
      {vendors.map((v) => <Card key={v.id} onPress={() => router.push(`/vendor/${v.id}`)}><View style={layout.row}><View style={layout.flex}><Text variant="heading">{v.name}</Text><Text>{v.category} · {v.area}</Text></View><SaveButton type="vendor" id={v.id} /></View></Card>)}
    </>}
  </CustomerPage>;
}
