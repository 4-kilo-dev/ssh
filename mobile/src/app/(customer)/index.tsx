import { useEffect, useMemo, useState } from "react";
import { FlatList, RefreshControl, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { usePullRefresh, useVenues } from "@/api/queries";
import type { VenueListItem } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { VenueCard } from "@/features/VenueCard";
import { useT } from "@/i18n";
import { colors, radius, space } from "@/theme";
import { Chip } from "@/ui/Chip";
import { Icon } from "@/ui/Icon";
import { IconButton, TabHeader, layout } from "@/ui/Layout";
import { EmptyState, ErrorView, LoadingView } from "@/ui/States";
import { Field } from "@/ui/Field";
import { Button } from "@/ui/Button";
import { Text } from "@/ui/Text";

const GUEST_FILTERS = [0, 50, 100, 300, 500];

/** Explore: search + two quick filters + venue cards. Tap a card → venue page. */
export default function Explore() {
  const t = useT();
  const router = useRouter();
  const { account } = useAuth();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [guests, setGuests] = useState(0);
  const [area, setArea] = useState<string | null>(null);
  const [type, setType] = useState<string | null>(null);
  const [amenity, setAmenity] = useState<string | null>(null);
  const [minimum, setMinimum] = useState("");
  const [maximum, setMaximum] = useState("");
  const [sort, setSort] = useState("recommended");
  const [expanded, setExpanded] = useState(false);

  // Wait until typing pauses before searching.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  const venues = useVenues({ query: query || undefined, guests: guests || undefined });
  const { refreshing, onRefresh } = usePullRefresh(venues.refetch);

  const areas = useMemo(
    () => [...new Set((venues.data ?? []).map((v) => v.area))].sort((a, b) => a.localeCompare(b)),
    [venues.data]
  );
  const list = useMemo(
    () => (venues.data ?? []).filter((v) => {
      const price = v.minPriceEtb ?? v.startingPriceEtb ?? 0;
      return (!area || v.area === area) && (!type || v.type === type) && (!amenity || v.amenities?.includes(amenity)) && (!minimum || price >= Number(minimum)) && (!maximum || (price > 0 && price <= Number(maximum)));
    }).sort((a, b) => sort === "price_asc" ? (a.minPriceEtb || a.startingPriceEtb || Number.MAX_SAFE_INTEGER) - (b.minPriceEtb || b.startingPriceEtb || Number.MAX_SAFE_INTEGER) : sort === "price_desc" ? (b.minPriceEtb ?? b.startingPriceEtb ?? 0) - (a.minPriceEtb ?? a.startingPriceEtb ?? 0) : sort === "capacity" ? b.maxCapacity - a.maxCapacity : sort === "newest" ? Date.parse(b.createdAt) - Date.parse(a.createdAt) : 0),
    [venues.data, area, type, amenity, minimum, maximum, sort]
  );
  const types = [...new Set((venues.data ?? []).map((v) => v.type))].sort();
  const amenities = [...new Set((venues.data ?? []).flatMap((v) => v.amenities ?? []))].sort();
  const clear = () => { setSearch(""); setQuery(""); setGuests(0); setArea(null); setType(null); setAmenity(null); setMinimum(""); setMaximum(""); setSort("recommended"); };

  const openVenue = (v: VenueListItem) =>
    router.push({ pathname: "/venue/[id]", params: { id: v.id, guests: guests ? String(guests) : "" } });

  const header = (
    <View>
      <View style={styles.searchBox}>
        <Icon name="search" size={20} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t("searchPlaceholder")}
          placeholderTextColor={colors.muted}
          style={styles.searchInput}
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel={t("searchPlaceholder")}
          maxFontSizeMultiplier={1.4}
        />
        {search ? (
          <IconButton icon="close" label={t("close")} onPress={() => setSearch("")} color={colors.muted} />
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={layout.chipsRow}>
        {GUEST_FILTERS.map((n) => (
          <Chip
            key={n}
            label={n === 0 ? t("anySize") : `${n}+`}
            icon={n === 0 ? undefined : "people-outline"}
            selected={guests === n}
            onPress={() => setGuests(n)}
          />
        ))}
      </ScrollView>

      {areas.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={layout.chipsRow}>
          <Chip label={t("allAreas")} selected={area === null} onPress={() => setArea(null)} />
          {areas.map((a) => (
            <Chip key={a} label={a} icon="location-outline" selected={area === a} onPress={() => setArea(a)} />
          ))}
        </ScrollView>
      ) : null}
      <View style={[layout.padded, { gap: space.sm, marginBottom: space.md }]}>
        <View style={layout.row}><Text style={layout.flex}>{list.length} venues</Text><Button title={expanded ? "Hide filters" : "More filters"} compact variant="secondary" icon="options-outline" onPress={() => setExpanded(!expanded)} /></View>
        {expanded ? <>
          <Text variant="label">Venue type</Text><View style={layout.wrap}><Chip label="All types" selected={!type} onPress={() => setType(null)} />{types.map((v) => <Chip key={v} label={v} selected={type === v} onPress={() => setType(v)} />)}</View>
          <Text variant="label">Amenities</Text><View style={layout.wrap}><Chip label="Any amenity" selected={!amenity} onPress={() => setAmenity(null)} />{amenities.map((v) => <Chip key={v} label={v} selected={amenity === v} onPress={() => setAmenity(v)} />)}</View>
          <View style={layout.row}><View style={layout.flex}><Field label="Min price (ETB)" value={minimum} onChangeText={(v) => setMinimum(v.replace(/\D/g, ""))} keyboardType="number-pad" /></View><View style={layout.flex}><Field label="Max price (ETB)" value={maximum} onChangeText={(v) => setMaximum(v.replace(/\D/g, ""))} keyboardType="number-pad" /></View></View>
          <Text variant="caption">Prices are advertised starting rates; final prices depend on the hall, package and guests. Check dates on the venue profile.</Text>
          <Text variant="label">Sort</Text><View style={layout.wrap}>{[["recommended", "Recommended"], ["price_asc", "Lowest price"], ["price_desc", "Highest price"], ["capacity", "Largest capacity"], ["newest", "Newest"]].map(([value, label]) => <Chip key={value} label={label} selected={sort === value} onPress={() => setSort(value)} />)}</View>
          <Button title="Clear filters" compact variant="ghost" onPress={clear} />
        </> : null}
      </View>
    </View>
  );

  return (
    <View style={layout.screen}>
      <TabHeader
        title={t("exploreTitle")}
        right={
          <IconButton icon={account ? "person" : "person-outline"} label={t("meTitle")} onPress={() => router.push("/me")} />
        }
      />
      {venues.isPending ? (
        <>
          {header}
          <LoadingView />
        </>
      ) : venues.isError && !venues.data ? (
        <>
          {header}
          <ErrorView error={venues.error} onRetry={() => venues.refetch()} />
        </>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(v) => v.id}
          renderItem={({ item }) => (
            <View style={layout.padded}>
              <VenueCard venue={item} onPress={() => openVenue(item)} />
            </View>
          )}
          ListHeaderComponent={header}
          ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.teal} />}
          ListEmptyComponent={
            <EmptyState icon="search-outline" title={t("noVenues")} body={t("noVenuesBody")} actionLabel="Clear filters" onAction={clear} />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    marginHorizontal: space.lg,
    marginTop: space.xs,
    paddingLeft: space.md,
    minHeight: 50,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, fontSize: 16, color: colors.ink, paddingVertical: space.md },
  listContent: { paddingBottom: space.xxl },
});
