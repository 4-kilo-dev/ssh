import { useState } from "react";
import { Alert, View } from "react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { isCopyKey, useT, type CopyKey } from "@/i18n";
import { AdminPage, Choices, useSuperAdmin } from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Notice, layout } from "@/ui/Layout";
import { ErrorView, LoadingView } from "@/ui/States";
import { Text } from "@/ui/Text";
import { FilterTabs, ListRow, Paragraph, RowGroup, SectionTitle, StatusBadge, etb, label, work } from "@/ui/Work";

type Rule = { id: string; name: string; pattern: string; ruleType: string; action: string; isActive: boolean };
type Data = {
  flags?: { id: string; status: string; partnerName: string; messagePreview: string; matchedReasons: string[] }[];
  threads?: { threadId: string; customerName: string; partnerName: string; subject: string; messages: { id: string; content: string }[] }[];
  rules?: Rule[];
  configs?: { id: string; category: string; partnerType: string; commissionType: string; commissionValue: number; minPriceFloorPct: number }[];
  items?: { id: string; partnerId: string; partnerType: string; partnerName: string; contactPhone: string; balanceEtb: number; minRequiredTopupEtb: number }[];
};
const sections = {
  Flags: "moderation/flags",
  Chats: "moderation/chats",
  Rules: "moderation/rules",
  CallQueue: "credit-call-queue",
  Commissions: "category-configs",
  Recovery: "accounts/reset-link",
};
type Section = keyof typeof sections;
type Method = "POST" | "PATCH" | "PUT" | "DELETE";

/** Moderation, credit calls, category commissions and account recovery for the operations team. */
export default function Operations() {
  const t = useT();
  const [tab, setTab] = useState<Section>("Flags");
  return (
    <AdminPage title={t("opsTitle")}>
      <FilterTabs<Section>
        value={tab}
        onChange={setTab}
        options={(Object.keys(sections) as Section[]).map((k) => ({ key: k, label: t(`ops_${k}` as CopyKey) }))}
      />
      <Tools key={tab} tab={tab} />
    </AdminPage>
  );
}

function Tools({ tab }: { tab: Section }) {
  const t = useT();
  const root = "/api/admin/" + sections[tab];
  const admin = useSuperAdmin();
  const { account } = useAuth();
  const [v, set] = useState<Record<string, string>>({ ruleType: "keyword", action: "warn_and_flag", partnerType: "venue", commissionType: "percentage" });
  const [flagView, setFlagView] = useState<"open" | "all">("open");
  const [chatView, setChatView] = useState<"all" | "flagged">("all");
  const [openThread, setOpenThread] = useState("");
  const path = root + (tab === "Chats" && chatView === "flagged" ? "?flaggedOnly=true" : "");
  const q = useQuery({ queryKey: ["operations", account?.id, path], queryFn: () => api<Data>(path), enabled: tab !== "Recovery" });
  const run = useMutation({
    mutationFn: ({ url, method, body }: { url: string; method: Method; body?: unknown }) =>
      api<{ resetUrl?: string; result?: { flagged: boolean; matchedReasons: string[]; finalContent: string } }>(url, { method, body }),
    onSuccess: async () => {
      if (tab !== "Recovery") await q.refetch();
    },
  });
  const words = (prefix: string, value: string) => (isCopyKey(`${prefix}${value}`) ? t(`${prefix}${value}` as CopyKey) : label(value));
  function confirm(title: string, body: unknown, method: Method = "POST", url = root) {
    Alert.alert(title, t("opsConfirmBody"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("confirm"), onPress: () => run.mutate({ url, method, body }) },
    ]);
  }
  const field = (k: string, text: string, numeric = false) => (
    <Field label={text} value={v[k] || ""} onChangeText={(s) => set((old) => ({ ...old, [k]: s }))} keyboardType={numeric ? "numbers-and-punctuation" : "default"} />
  );
  const choice = (k: string, text: string, list: string[], prefix: string) => (
    <Choices label={text} value={v[k]} values={list} onChange={(x) => set((old) => ({ ...old, [k]: x }))} format={(x) => words(prefix, x)} />
  );

  if (tab !== "Recovery" && q.isPending) return <LoadingView />;
  if (q.isError) return <ErrorView error={q.error} onRetry={q.refetch} />;
  const data = q.data ?? {};
  const result = run.data?.result;
  const flags = (data.flags ?? []).filter((f) => flagView === "all" || f.status === "open");
  const lists = [data.threads, data.items, data.configs, data.rules, tab === "Flags" ? flags : undefined];
  const empty = lists.some((list) => list?.length === 0);

  return (
    <>
      {run.error ? (
        <Notice tone="danger">{run.error.message}</Notice>
      ) : run.isSuccess ? (
        <Notice tone="success">
          {result ? (result.flagged ? t("opsTestMatched", { reasons: result.matchedReasons.join(", ") }) : t("opsTestNoMatch")) : t("opsSaved")}
        </Notice>
      ) : null}

      {tab === "Recovery" ? (
        <View style={work.stack}>
          {field("phone", t("opsPhone"))}
          <Button
            title={t("opsResetLink")}
            disabled={!v.phone?.trim() || run.isPending}
            onPress={() => confirm(t("opsResetQ", { phone: v.phone }), { phone: v.phone.trim() })}
          />
          {run.data?.resetUrl ? (
            <>
              <Notice tone="warning">{t("opsResetPrivate")}</Notice>
              <RowGroup>
                <Paragraph>{run.data.resetUrl}</Paragraph>
              </RowGroup>
              <Button title={t("opsHideLink")} variant="secondary" onPress={() => run.reset()} />
            </>
          ) : null}
        </View>
      ) : null}

      {tab === "Flags" ? (
        <FilterTabs<"open" | "all">
          value={flagView}
          onChange={setFlagView}
          options={[
            { key: "open", label: t("opsOpen"), count: (data.flags ?? []).filter((f) => f.status === "open").length },
            { key: "all", label: t("opsAll"), count: data.flags?.length },
          ]}
        />
      ) : null}
      {flags.map((f) => (
        <View key={f.id} style={work.stack}>
          <RowGroup>
            <ListRow
              title={f.partnerName}
              subtitle={f.messagePreview}
              badge={<StatusBadge status={f.status === "confirmed_violation" ? "rejected" : f.status === "false_positive" ? "resolved" : "open"} text={words("flag_", f.status)} />}
              meta={f.matchedReasons.join(", ")}
            />
          </RowGroup>
          {f.status === "open" ? (
            <>
              {field(f.id, t("opsReviewNote"))}
              <View style={layout.row}>
                <Button
                  title={t("opsFalsePositive")}
                  variant="secondary"
                  compact
                  style={layout.flex}
                  disabled={run.isPending}
                  onPress={() => confirm(t("opsFalsePositiveQ"), { flagId: f.id, status: "false_positive", reviewNote: v[f.id] }, "PATCH")}
                />
                <Button
                  title={t("opsConfirmViolation")}
                  variant="danger"
                  compact
                  style={layout.flex}
                  disabled={run.isPending}
                  onPress={() => confirm(t("opsConfirmViolationQ"), { flagId: f.id, status: "confirmed_violation", reviewNote: v[f.id] }, "PATCH")}
                />
              </View>
            </>
          ) : null}
        </View>
      ))}

      {tab === "Chats" ? (
        <FilterTabs<"all" | "flagged">
          value={chatView}
          onChange={setChatView}
          options={[
            { key: "all", label: t("opsAll") },
            { key: "flagged", label: t("opsFlagged") },
          ]}
        />
      ) : null}
      {data.threads?.length ? (
        <RowGroup>
          {data.threads.map((th) => (
            <View key={th.threadId}>
              <ListRow
                title={`${th.partnerName} · ${th.customerName}`}
                subtitle={th.subject}
                meta={t("opsMessages", { n: th.messages.length })}
                onPress={() => setOpenThread(openThread === th.threadId ? "" : th.threadId)}
              />
              {openThread === th.threadId ? th.messages.map((m) => <Paragraph key={m.id}>{m.content}</Paragraph>) : null}
            </View>
          ))}
        </RowGroup>
      ) : null}

      {tab === "Rules" ? (
        <View style={work.stack}>
          <SectionTitle>{t("opsNewRule")}</SectionTitle>
          {field("name", t("opsRuleName"))}
          {choice("ruleType", t("opsRuleType"), ["keyword", "regex", "allowlist"], "rt_")}
          {field("pattern", t("opsPattern"))}
          {choice("action", t("opsRuleAction"), ["warn_and_flag", "redact_and_warn", "block_message"], "ra_")}
          {field("sample", t("opsSample"))}
          <View style={layout.row}>
            <Button
              title={t("opsTestRule")}
              variant="secondary"
              compact
              style={layout.flex}
              disabled={!v.sample || run.isPending}
              onPress={() =>
                run.mutate({
                  url: "/api/admin/moderation/test",
                  method: "POST",
                  body: { sampleText: v.sample, draftPattern: v.pattern, draftRuleType: v.ruleType, draftAction: v.action },
                })
              }
            />
            {admin ? (
              <Button
                title={t("opsCreateRule")}
                compact
                style={layout.flex}
                disabled={!v.pattern || !v.name || run.isPending}
                onPress={() => confirm(t("opsAddRuleQ"), { name: v.name, pattern: v.pattern, ruleType: v.ruleType, action: v.action })}
              />
            ) : null}
          </View>
        </View>
      ) : null}
      {data.rules?.map((r) => (
        <View key={r.id} style={work.stack}>
          <RowGroup>
            <ListRow
              title={r.name}
              subtitle={`${words("rt_", r.ruleType)} · ${r.pattern}`}
              badge={<StatusBadge status={r.isActive ? "active" : "suspended"} text={r.isActive ? t("opsEnable") : t("opsDisable")} />}
              meta={words("ra_", r.action)}
            />
          </RowGroup>
          {admin ? (
            <>
              {field(r.id, t("opsReplacePattern"))}
              <View style={layout.row}>
                <Button
                  title={r.isActive ? t("opsDisable") : t("opsEnable")}
                  variant="secondary"
                  compact
                  style={layout.flex}
                  disabled={run.isPending}
                  onPress={() => confirm(t("opsChangeRuleQ"), { isActive: !r.isActive }, "PATCH", root + "/" + r.id)}
                />
                <Button
                  title={t("opsUpdatePattern")}
                  variant="secondary"
                  compact
                  style={layout.flex}
                  disabled={!v[r.id] || run.isPending}
                  onPress={() => confirm(t("opsChangeRuleQ"), { pattern: v[r.id] }, "PATCH", root + "/" + r.id)}
                />
              </View>
              <Button
                title={t("opsDeleteRule")}
                variant="danger"
                compact
                disabled={run.isPending}
                onPress={() => confirm(t("opsDeleteRuleQ", { name: r.name }), undefined, "DELETE", root + "/" + r.id)}
              />
            </>
          ) : null}
        </View>
      ))}

      {data.items?.map((p) => {
        const target = { partnerId: p.partnerId, partnerType: p.partnerType };
        const amount = v["amount" + p.id];
        return (
          <View key={p.id} style={work.stack}>
            <RowGroup>
              <ListRow
                title={p.partnerName}
                subtitle={t("opsBalanceLine", { balance: etb(p.balanceEtb), min: etb(p.minRequiredTopupEtb) })}
                meta={`${words("pt_", p.partnerType)} · ${p.contactPhone}`}
              />
            </RowGroup>
            {field(p.id, t("opsCallNotes"))}
            <View style={layout.row}>
              <Button
                title={t("opsLogCall")}
                variant="secondary"
                compact
                style={layout.flex}
                disabled={!v[p.id] || run.isPending}
                onPress={() => confirm(t("opsSaveCallQ"), { ...target, notes: v[p.id] })}
              />
              <Button
                title={t("opsLogRemind")}
                compact
                style={layout.flex}
                disabled={!v[p.id] || run.isPending}
                onPress={() => confirm(t("opsRemindQ", { name: p.partnerName }), { ...target, notes: v[p.id], sendReminder: true })}
              />
            </View>
            {field("amount" + p.id, t("opsAdjustAmount"), true)}
            <Button
              title={t("opsAdjustCredit")}
              variant="secondary"
              compact
              disabled={!v[p.id]?.trim() || !Number.isSafeInteger(+amount) || !+amount || run.isPending}
              onPress={() =>
                confirm(
                  t("opsAdjustQ", { name: p.partnerName, amount: etb(+amount) }),
                  { ...target, amountEtb: Number(amount), note: v[p.id], entryType: "admin_adjustment" },
                  "POST",
                  "/api/credits/adjust",
                )
              }
            />
          </View>
        );
      })}

      {tab === "Commissions" && admin ? (
        <View style={work.stack}>
          <SectionTitle>{t("opsNewCommission")}</SectionTitle>
          {choice("partnerType", t("opsAppliesTo"), ["venue", "vendor"], "pt_")}
          {field("category", t("opsCategory"))}
          {choice("commissionType", t("opsCommission"), ["fixed", "percentage"], "ct_")}
          {field("commissionValue", t("opsCommission"), true)}
          {field("minPriceFloorPct", t("opsFloor"), true)}
          <Button
            title={t("opsSaveCategory")}
            disabled={
              !v.category || !v.commissionValue || !v.minPriceFloorPct || ![+v.commissionValue, +v.minPriceFloorPct].every(Number.isFinite) || run.isPending
            }
            onPress={() =>
              confirm(
                t("opsUpdateCategoryQ", { category: v.category }),
                {
                  partnerType: v.partnerType,
                  category: v.category,
                  commissionType: v.commissionType,
                  commissionValue: +v.commissionValue,
                  minPriceFloorPct: +v.minPriceFloorPct,
                },
                "PUT",
              )
            }
          />
        </View>
      ) : null}
      {data.configs?.length ? (
        <RowGroup>
          {data.configs.map((c) => (
            <View key={c.id}>
              <ListRow
                title={`${words("pt_", c.partnerType)} · ${c.category}`}
                subtitle={t("opsFloorLine", {
                  value: c.commissionType === "percentage" ? `${c.commissionValue}%` : etb(c.commissionValue),
                  floor: c.minPriceFloorPct,
                })}
              />
              {admin ? (
                <View style={work.inset}>
                  <Button
                    title={t("opsRemoveOverride")}
                    variant="danger"
                    compact
                    disabled={run.isPending}
                    onPress={() => confirm(t("opsRemoveOverrideQ", { category: c.category }), undefined, "DELETE", root + "?id=" + encodeURIComponent(c.id))}
                  />
                </View>
              ) : null}
            </View>
          ))}
        </RowGroup>
      ) : null}

      {empty ? (
        <RowGroup>
          <ListRow icon="checkmark-done-outline" title={t("opsNoResults")} />
        </RowGroup>
      ) : null}
      {tab !== "Recovery" && q.isFetching ? <Text variant="caption">…</Text> : null}
    </>
  );
}
