import { useT } from "@/i18n";
import { ScrollView, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { customerApi, etb } from "@/api/customer";
import { keys, useVenueCalendar } from "@/api/queries";
import { absoluteUrl } from "@/config";
import { RemoteImage } from "@/ui/Remote";
import { Button } from "@/ui/Button";
import { Chip } from "@/ui/Chip";
import { Card, Notice, layout } from "@/ui/Layout";
import { Text } from "@/ui/Text";
import { ErrorView, LoadingView } from "@/ui/States";
export default function HallDetail() {
  const t = useT();
  const { venueId, hallId } = useLocalSearchParams<{ venueId: string; hallId: string }>();
  const router = useRouter();
  const q = useQuery({ queryKey: keys.venue(venueId), queryFn: () => customerApi.venue(venueId) });
  const calendar = useVenueCalendar(venueId);
  if (q.isPending) return <LoadingView />;
  if (q.isError) return <ErrorView error={q.error} onRetry={q.refetch} />;
  const h = q.data.halls.find((x) => x.id === hallId);
  if (!h) return <Notice tone="warning">{t("s_this_hall_is_no_longer_available")}</Notice>;
  const slots =
    calendar.data?.days.flatMap((d) => {
      const a = d.halls.find((x) => x.hallId === hallId);
      if (!a) return [];
      const parts = Object.entries(a.free)
        .filter(([, open]) => open)
        .map(([k]) => k);
      return parts.length ? [{ date: d.date, parts }] : [];
    }) ?? [];
  return (
    <ScrollView style={layout.screen} contentContainerStyle={{ padding: 18, gap: 14, paddingBottom: 64 }}>
      <Stack.Screen options={{ title: h.name }} />
      {h.photos?.map((uri) => (
        <RemoteImage
          key={uri}
          uri={absoluteUrl(uri)}
          style={{ width: "100%", height: 230, borderRadius: 16 }}
        />
      ))}
      <Text variant="heading">
        {q.data.venue.name} · {h.name}
      </Text>
      <Text>
        {h.setting} · Up to {h.capacity} guests
      </Text>
      {h.notes ? <Text>{h.notes}</Text> : null}
      <Card>
        <Text variant="heading">{t("s_hall_rates")}</Text>
        {h.pricePerDayEtb != null ? <Text>Full day · {etb(h.pricePerDayEtb)}</Text> : null}
        {h.morningPriceEtb != null ? <Text>Morning · {etb(h.morningPriceEtb)}</Text> : null}
        {h.eveningPriceEtb != null ? <Text>Evening · {etb(h.eveningPriceEtb)}</Text> : null}
      </Card>
      {q.data.packages
        ?.filter((p) => p.isActive && (!p.hallId || p.hallId === hallId))
        .map((p) => (
          <Card key={p.id}>
            <Text variant="heading">{p.name}</Text>
            <Text>
              {etb(p.priceEtb)} {p.pricingModel === "per_guest" ? "per guest" : "flat rate"}
            </Text>
            <Text>{p.description}</Text>
          </Card>
        ))}
      <Text variant="heading">{t("s_available_dates")}</Text>
      {calendar.isPending ? (
        <LoadingView />
      ) : calendar.isError ? (
        <ErrorView error={calendar.error} onRetry={calendar.refetch} />
      ) : slots.length ? (
        <View style={layout.wrap}>
          {slots.map((s) => (
            <Chip
              key={s.date}
              label={s.date + " · " + s.parts.join(", ")}
              selected={false}
              onPress={() =>
                router.push({
                  pathname: "/book",
                  params: { venueId, hallId, date: s.date, part: s.parts[0] },
                })
              }
            />
          ))}
        </View>
      ) : (
        <Notice>{t("s_no_openings_in_this_date_range")}</Notice>
      )}
      <Button
        title={t("s_ask_about_this_hall")}
        variant="secondary"
        onPress={() =>
          router.push({
            pathname: "/chat/new",
            params: { venueId, text: t("askHallAvailable", { hall: h.name }) },
          })
        }
      />
    </ScrollView>
  );
}
