import { useT } from "@/i18n";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { adminApi, type AuditEntry } from "@/api/admin";
import { AdminPage, adminKeys, human, useSuperAdmin, when } from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { layout } from "@/ui/Layout";
import { Text } from "@/ui/Text";
import { Icon } from "@/ui/Icon";
import { KeyValue, ListRow, RowGroup, SearchBar, work } from "@/ui/Work";
import { colors, space } from "@/theme";

/** "payment.approved" → "Payment approved" */
const actionName = (a: string) => human(a.replace(/[._]/g, " "));

export default function AdminAudit() {
  const t = useT();
  const superAdmin = useSuperAdmin();
  const [filters, setFilters] = useState({ action: "", targetType: "", actorId: "" });
  const [draft, setDraft] = useState(filters);
  const [showFilters, setShowFilters] = useState(false);
  const [search, setSearch] = useState("");
  const list = useQuery({ queryKey: adminKeys("audit", filters), queryFn: () => adminApi.audit(filters), enabled: superAdmin });
  const active = Object.values(filters).filter(Boolean).length;
  const visible = (list.data ?? []).filter((e) => `${e.action} ${e.targetType}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <AdminPage title={t("s_audit_log")} query={list} superOnly>
      <View style={layout.row}>
        <View style={layout.flex}>
          <SearchBar value={search} onChange={setSearch} placeholder={t("s_search_loaded_events")} />
        </View>
        <Button title={active ? `Filters · ${active}` : "Filters"} icon="options-outline" variant="secondary" compact onPress={() => setShowFilters(!showFilters)} />
      </View>
      {showFilters ? (
        <View style={work.stack}>
          <Field label={t("s_action")} value={draft.action} onChangeText={(action) => setDraft({ ...draft, action })} placeholder="payment.approved" autoCapitalize="none" />
          <Field label={t("s_target_type")} value={draft.targetType} onChangeText={(targetType) => setDraft({ ...draft, targetType })} placeholder={t("s_venue_vendor_payment")} autoCapitalize="none" />
          <Field label={t("s_actor_account_id")} value={draft.actorId} onChangeText={(actorId) => setDraft({ ...draft, actorId })} autoCapitalize="none" />
          <View style={layout.row}>
            <Button title={t("s_clear")} variant="ghost" compact style={layout.flex} onPress={() => { const empty = { action: "", targetType: "", actorId: "" }; setDraft(empty); setFilters(empty); }} />
            <Button title={t("s_apply")} compact style={layout.flex} onPress={() => { setFilters({ action: draft.action.trim(), targetType: draft.targetType.trim(), actorId: draft.actorId.trim() }); setShowFilters(false); }} />
          </View>
        </View>
      ) : null}
      <Text variant="caption">{t("s_latest_200_events_this_history_can_t")}</Text>
      <RowGroup>
        {visible.length ? visible.map((e) => <AuditRow key={e.id} entry={e} />) : <ListRow icon="time-outline" title={t("s_no_matching_events")} />}
      </RowGroup>
    </AdminPage>
  );
}

function AuditRow({ entry }: { entry: AuditEntry }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const meta = Object.entries(entry.metadata ?? {});
  return (
    <View>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <View style={layout.flex}>
          <Text variant="label">{actionName(entry.action)}</Text>
          <Text variant="caption">{`${human(entry.targetType)} · ${when(entry.createdAt)}`}</Text>
        </View>
        <Icon name={open ? "chevron-up" : "chevron-down"} size={18} color={colors.muted} />
      </Pressable>
      {open ? (
        <View style={styles.details}>
          <KeyValue label={t("s_target_id")} value={entry.targetId} mono />
          <KeyValue label={t("s_by")} value={entry.actorId ?? "System"} mono />
          {meta.map(([k, v]) => (
            <KeyValue key={k} label={human(k)} value={typeof v === "object" ? JSON.stringify(v) : String(v)} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 60, paddingHorizontal: space.lg, paddingVertical: space.md },
  pressed: { backgroundColor: colors.paper },
  details: { backgroundColor: colors.paper, paddingBottom: space.sm },
});
