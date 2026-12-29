import { useMemo, useState } from "react";
import { FlatList, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { usePullRefresh, useVendors } from "@/api/queries";
import { VendorCard } from "@/features/VendorCard";
import { useT } from "@/i18n";
import { colors, space } from "@/theme";
import { Chip } from "@/ui/Chip";
import { TabHeader, layout } from "@/ui/Layout";
import { EmptyState, ErrorView, LoadingView } from "@/ui/States";
import { Field } from "@/ui/Field";
import { Button } from "@/ui/Button";
import { Text } from "@/ui/Text";

/** Vendors: category chips + ranked list (featured, then verified). Tap → profile → Call. */
export default function VendorsTab() {
  const t = useT();
  const router = useRouter();
  const vendors = useVendors();
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [area, setArea] = useState<string | null>(null);
  const [service, setService] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [minimum, setMinimum] = useState("");
  const [maximum, setMaximum] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [sort, setSort] = useState("recommended");
  const { refreshing, onRefresh } = usePullRefresh(vendors.refetch);

  const categories = useMemo(
    () => [...new Set((vendors.data ?? []).map((v) => v.category))].sort((a, b) => a.localeCompare(b)),
    [vendors.data]
  );
  const list = useMemo(
    () => (vendors.data ?? []).filter((v) => (!category || v.category === category) && (!area || v.area === area) && (!service || v.services?.includes(service)) && (!verified || v.verified) && `${v.name} ${v.category} ${v.area ?? ""} ${v.services?.join(" ") ?? ""}`.toLowerCase().includes(query.toLowerCase()) && (!minimum || (v.startingPriceEtb != null && v.startingPriceEtb >= Number(minimum))) && (!maximum || (v.startingPriceEtb != null && v.startingPriceEtb <= Number(maximum)))).sort((a, b) => sort === "price" ? (a.startingPriceEtb ?? Number.MAX_SAFE_INTEGER) - (b.startingPriceEtb ?? Number.MAX_SAFE_INTEGER) : sort === "newest" ? Date.parse(b.createdAt) - Date.parse(a.createdAt) : 0),
    [vendors.data, category, area, service, verified, query, minimum, maximum, sort]
  );
  const areas = [...new Set((vendors.data ?? []).flatMap((v) => v.area ? [v.area] : []))].sort();
  const services = [...new Set((vendors.data ?? []).flatMap((v) => v.services ?? []))].sort();
  const clear = () => { setCategory(null); setQuery(""); setArea(null); setService(null); setVerified(false); setMinimum(""); setMaximum(""); setSort("recommended"); };

  const chips =
    categories.length > 1 ? (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={layout.chipsRow}>
        <Chip label={t("allCategories")} selected={category === null} onPress={() => setCategory(null)} />
        {categories.map((c) => (
          <Chip key={c} label={c} selected={category === c} onPress={() => setCategory(c)} />
        ))}
      </ScrollView>
    ) : undefined;

  return (
    <View style={layout.screen}>
      <TabHeader title={t("vendorsTitle")} />
      {vendors.isPending ? (
        <LoadingView />
      ) : vendors.isError && !vendors.data ? (
        <ErrorView error={vendors.error} onRetry={() => vendors.refetch()} />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(v) => v.id}
          ListHeaderComponent={<>
            <View style={layout.padded}><Field label={t("s_search_vendors")} value={query} onChangeText={setQuery} placeholder={t("s_name_area_or_service")} />
              <View style={[layout.row, { marginBottom: space.sm }]}><Text style={layout.flex}>{list.length} vendors</Text><Button title={expanded ? "Hide filters" : "Filters"} compact variant="secondary" onPress={() => setExpanded(!expanded)} /></View>
            </View>{chips}
            {expanded ? <View style={[layout.padded, { gap: space.sm, marginBottom: space.md }]}>
              <Text variant="label">{t("area")}</Text><View style={layout.wrap}><Chip label={t("allAreas")} selected={!area} onPress={() => setArea(null)} />{areas.map((a) => <Chip key={a} label={a} selected={area === a} onPress={() => setArea(a)} />)}</View>
              <Text variant="label">{t("s_service")}</Text><View style={layout.wrap}><Chip label={t("s_any_service")} selected={!service} onPress={() => setService(null)} />{services.map((s) => <Chip key={s} label={s} selected={service === s} onPress={() => setService(s)} />)}</View>
              <Chip label={t("s_verified_vendors_only")} selected={verified} onPress={() => setVerified(!verified)} />
              <View style={layout.row}><View style={layout.flex}><Field label={t("s_min_price_etb")} value={minimum} onChangeText={(v) => setMinimum(v.replace(/\D/g, ""))} keyboardType="number-pad" /></View><View style={layout.flex}><Field label={t("s_max_price_etb")} value={maximum} onChangeText={(v) => setMaximum(v.replace(/\D/g, ""))} keyboardType="number-pad" /></View></View>
              <View style={layout.wrap}>{[["recommended", "Recommended"], ["price", "Lowest price"], ["newest", "Newest"]].map(([key, label]) => <Chip key={key} label={label} selected={sort === key} onPress={() => setSort(key)} />)}</View>
              <Button title={t("s_clear_filters")} variant="ghost" compact onPress={clear} />
            </View> : null}
          </>}
          renderItem={({ item }) => (
            <View style={layout.padded}>
              <VendorCard vendor={item} onPress={() => router.push(`/vendor/${item.id}`)} />
            </View>
          )}
          ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.teal} />}
          ListEmptyComponent={<EmptyState icon="storefront-outline" title={t("noVendors")} actionLabel={t("s_clear_filters")} onAction={clear} />}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: space.xxl },
});
