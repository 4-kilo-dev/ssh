import { useState, type ReactNode } from "react";
import { Alert, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { colors, space } from "@/theme";
import { Card, IconButton, layout, Notice, TabHeader } from "./Layout";
import { Text } from "./Text";
import { Chip } from "./Chip";
import { ErrorView, LoadingView, useErrorMessage } from "./States";
import type { MetricGroup, MetricValue } from "@/api/admin";

export const adminKeys = (key: string, extra?: unknown) => ["admin", key, ...(extra === undefined ? [] : [extra])];
export const human = (value: string) => value.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").replace(/^./, c => c.toUpperCase()).replace(/Etb\b/gi, "ETB").replace(/Pct\b/gi, "%");
export const etb = (value: number) => `ETB ${Number(value).toLocaleString()}`;
export const when = (value?: string | null) => value ? new Date(value).toLocaleString() : "—";
export function useSuperAdmin() { return useAuth().account?.role === "super_admin"; }

type QueryState = { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown; isRefetching: boolean };
export function AdminPage({ title, children, query, home, superOnly }: { title: string; children: ReactNode; query?: QueryState; home?: boolean; superOnly?: boolean }) {
  const router = useRouter();
  const superAdmin = useSuperAdmin();
  return <View style={layout.screen}>
    <TabHeader title={title} right={home ? <IconButton icon="person-outline" label="My profile" onPress={() => router.push("/me")} /> : <IconButton icon="arrow-back" label="Back to administration" onPress={() => router.canGoBack() ? router.back() : router.replace("/(admin)/admin")} />} />
    {superOnly && !superAdmin ? <Notice tone="warning">This area requires Super Admin access.</Notice> : query?.isPending ? <LoadingView /> : query?.isError ? <ErrorView error={query.error} onRetry={() => query.refetch()} /> :
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} refreshControl={query ? <RefreshControl refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }} tintColor={colors.teal} /> : undefined}>{children}</ScrollView>}
  </View>;
}
export function Choices<T extends string>({ label, value, values, onChange, disabled }: { label: string; value: T; values: readonly T[]; onChange: (value: T) => void; disabled?: boolean }) {
  return <View style={styles.choices}><Text variant="label">{label}</Text><View style={layout.wrap}>{values.map(item => <Chip key={item} label={human(item)} selected={item === value} onPress={() => onChange(item)} disabled={disabled} />)}</View></View>;
}
export function Detail({ label, value }: { label: string; value: string | number | null | undefined }) {
  return <View style={styles.detail}><Text variant="caption">{label}</Text><Text selectable>{value ?? "—"}</Text></View>;
}
export function AdminEmpty({ children }: { children: string }) { return <Notice>{children}</Notice>; }
export function MetricCards({ data }: { data: MetricGroup }) {
  function render(key: string, value: MetricValue, depth: number): ReactNode {
    if (value === null) return null;
    if (Array.isArray(value)) return <View key={key} style={styles.metrics}><Text variant="label">{human(key)}</Text>{value.length ? value.map((v, i) => render(String(i + 1), v, depth + 1)) : <Text variant="caption">No data yet</Text>}</View>;
    if (typeof value === "object") return <View key={key} style={styles.metrics}><Text variant={depth === 0 ? "heading" : "label"}>{human(key)}</Text>{Object.entries(value).map(([k, v]) => render(k, v, depth + 1))}</View>;
    return <View key={key} style={styles.metric}><Text variant="caption" style={layout.flex}>{human(key)}</Text><Text variant="label">{typeof value === "number" ? key.endsWith("Etb") ? etb(value) : `${value.toLocaleString()}${key.endsWith("Pct") ? "%" : ""}` : value}</Text></View>;
  }
  return <Card>{Object.entries(data).map(([key, value]) => render(key, value, 0))}</Card>;
}
export function useAdminAction() {
  const cache = useQueryClient();
  const errorMessage = useErrorMessage();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ success: boolean; message: string } | null>(null);
  async function run(task: () => Promise<unknown>, message = "Changes saved.") {
    if (busy) return;
    setBusy(true); setFeedback(null);
    try { await task(); await cache.invalidateQueries(); setFeedback({ success: true, message }); }
    catch (error) { setFeedback({ success: false, message: errorMessage(error) }); }
    finally { setBusy(false); }
  }
  function confirm(title: string, body: string, task: () => Promise<unknown>, message?: string) {
    if (busy) return;
    Alert.alert(title, body, [{ text: "Cancel", style: "cancel" }, { text: "Confirm", onPress: () => void run(task, message) }]);
  }
  return { busy, run, confirm, feedback: feedback ? <Notice tone={feedback.success ? "success" : "danger"}>{feedback.message}</Notice> : null };
}
export const adminStyles = StyleSheet.create({ stack: { gap: space.md }, card: { gap: space.sm }, actions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm }, subtle: { color: colors.muted } });
const styles = StyleSheet.create({ content: { padding: space.lg, paddingBottom: 80, gap: space.lg }, choices: { gap: space.sm, marginBottom: space.md }, detail: { gap: 3, marginVertical: space.xs }, metrics: { gap: space.sm, marginVertical: space.md }, metric: { flexDirection: "row", gap: space.md, justifyContent: "space-between", paddingVertical: space.sm } });
