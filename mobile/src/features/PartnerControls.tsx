import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { useManagedVenues } from "@/api/partner";
import { colors, space } from "@/theme";
import { Chip } from "@/ui/Chip";
import { Card, layout } from "@/ui/Layout";
import { Text } from "@/ui/Text";
import { label } from "@/ui/Work";

export const etb = (value: number) => `ETB ${value.toLocaleString()}`;
export const readable = (value: string | null | undefined) => (value ? label(value) : "—");
export const partnerContent = { padding: space.lg, paddingBottom: space.xxl * 2, gap: space.md };

export function VenueContext() {
  const managed = useManagedVenues();
  const data = managed.data;
  if (!data?.venue) return null;
  return <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.xs }}>
    {data.venues.length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap: space.sm}}>
      {data.venues.map(venue => <Chip key={venue.id} label={venue.name} selected={data.venue?.id === venue.id} onPress={() => managed.selectVenue(venue.id)} />)}
    </ScrollView> : <Text variant="label">{data.venue.name}</Text>}
    <Text variant="caption">{readable(data.role ?? "staff")}{data.isConciergeOperator ? " · Concierge access" : ""}</Text>
  </View>;
}

export function Metrics({items}: {items: Array<[string, string | number | null]>}) {
  return <View style={[layout.wrap, {alignItems: "stretch"}]}>{items.map(([label, value]) =>
    <Card key={label} style={{flexGrow: 1, flexBasis: "44%", padding: space.md, gap: space.xs}}>
      <Text variant="heading" color={colors.teal}>{value ?? "—"}</Text><Text variant="caption">{label}</Text>
    </Card>)}</View>;
}

export function Panel({title, children}: {title: string; children: ReactNode}) {
  return <Card style={{gap: space.md}}><Text variant="heading">{title}</Text>{children}</Card>;
}
