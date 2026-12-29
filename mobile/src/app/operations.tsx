import { useState } from "react";
import { View, Alert } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { Field } from "@/ui/Field";
import { Chip } from "@/ui/Chip";
import { Button } from "@/ui/Button";
import { Card, Notice, layout } from "@/ui/Layout";
import { Text } from "@/ui/Text";
import { ErrorView, LoadingView } from "@/ui/States";
import { AdminPage, useSuperAdmin } from "@/ui/Admin";
type Rule = {
  id: string;
  name: string;
  pattern: string;
  ruleType: string;
  action: string;
  isActive: boolean;
};
type Data = {
  flags?: {
    id: string;
    status: string;
    partnerName: string;
    messagePreview: string;
    matchedReasons: string[];
  }[];
  threads?: {
    threadId: string;
    customerName: string;
    partnerName: string;
    subject: string;
    messages: { id: string; content: string }[];
  }[];
  rules?: Rule[];
  configs?: {
    id: string;
    category: string;
    partnerType: string;
    commissionType: string;
    commissionValue: number;
    minPriceFloorPct: number;
  }[];
  items?: {
    id: string;
    partnerId: string;
    partnerType: string;
    partnerName: string;
    contactPhone: string;
    balanceEtb: number;
    minRequiredTopupEtb: number;
  }[];
};
const sections = {
  Flags: "moderation/flags",
  Chats: "moderation/chats",
  Rules: "moderation/rules",
  "Call queue": "credit-call-queue",
  Commissions: "category-configs",
  "Account recovery": "accounts/reset-link",
};
type Section = keyof typeof sections;
export default function Operations() {
  const [tab, set] = useState<Section>("Flags");
  return (
    <AdminPage title="Operations">
      <View style={layout.wrap}>
        {(Object.keys(sections) as Section[]).map((k) => (
          <Chip key={k} label={k} selected={k === tab} onPress={() => set(k)} />
        ))}
      </View>
      <Tools key={tab} tab={tab} />
    </AdminPage>
  );
}
function Tools({ tab }: { tab: Section }) {
  const root = "/api/admin/" + sections[tab];
  const admin = useSuperAdmin(),
    { account } = useAuth();
  const [v, set] = useState<Record<string, string>>({
    ruleType: "keyword",
    action: "warn_and_flag",
    partnerType: "venue",
    commissionType: "percentage",
  });
  const [id, select] = useState("");
  const path = root + (tab === "Chats" && v.filter === "Flagged" ? "?flaggedOnly=true" : "");
  const q = useQuery({
    queryKey: ["operations", account?.id, path],
    queryFn: () => api<Data>(path),
    enabled: tab !== "Account recovery",
  });
  const run = useMutation({
    mutationFn: ({
      url,
      method,
      body,
    }: {
      url: string;
      method: "POST" | "PATCH" | "PUT" | "DELETE";
      body?: unknown;
    }) =>
      api<{
        resetUrl?: string;
        result?: { flagged: boolean; matchedReasons: string[]; finalContent: string };
      }>(url, { method, body }),
    onSuccess: async () => {
      if (tab !== "Account recovery") await q.refetch();
    },
  });
  function confirm(
    title: string,
    body: unknown,
    method: "POST" | "PATCH" | "PUT" | "DELETE" = "POST",
    url = root,
  ) {
    Alert.alert(title, "This change will be saved to the current workspace.", [
      { text: "Cancel" },
      { text: "Confirm", onPress: () => run.mutate({ url, method, body }) },
    ]);
  }
  const field = (k: string, label: string) => (
    <Field label={label} value={v[k] || ""} onChangeText={(s) => set((old) => ({ ...old, [k]: s }))} />
  );
  const choices = (k: string, list: string[]) => (
    <View style={layout.wrap}>
      {list.map((x) => (
        <Chip
          key={x}
          label={x.replaceAll("_", " ")}
          selected={v[k] === x}
          onPress={() => set({ ...v, [k]: x })}
        />
      ))}
    </View>
  );
  const button = (title: string, fn: () => void, disabled = false) => (
    <Button title={title} disabled={disabled || run.isPending} onPress={fn} />
  );
  if (tab !== "Account recovery" && q.isPending) return <LoadingView />;
  if (q.isError) return <ErrorView error={q.error} onRetry={q.refetch} />;
  const data = q.data ?? {};
  const result = run.data?.result;
  return (
    <>
      {run.error ? (
        <Notice tone="danger">{run.error.message}</Notice>
      ) : run.isSuccess ? (
        <Notice tone="success">
          {result
            ? (result.flagged ? "Flagged · " + result.matchedReasons.join(", ") : "No matches") +
              " · " +
              result.finalContent
            : "Request completed"}
        </Notice>
      ) : null}
      {tab === "Account recovery" ? (
        <Card style={{ gap: 12 }}>
          {field("phone", "Verified account phone")}
          {button(
            "Generate single-use reset link",
            () => confirm("Issue a reset link for " + v.phone + "?", { phone: v.phone.trim() }),
            !v.phone?.trim(),
          )}
          {run.data?.resetUrl ? (
            <>
              <Text>Private link · expires in 15 minutes</Text>
              <Text selectable>{run.data.resetUrl}</Text>
              {button("Hide link", () => run.reset())}
            </>
          ) : null}
        </Card>
      ) : null}
      {tab === "Chats" ? choices("filter", ["All", "Flagged"]) : null}
      {data.threads?.map((t) => (
        <Card key={t.threadId} onPress={() => select(id === t.threadId ? "" : t.threadId)}>
          <Text variant="heading">
            {t.partnerName} · {t.customerName}
          </Text>
          <Text>
            {t.subject} · {t.messages.length} messages
          </Text>
          {id === t.threadId ? t.messages.map((m) => <Text key={m.id}>{m.content}</Text>) : null}
        </Card>
      ))}
      {data.flags?.map((f) => (
        <Card key={f.id} style={{ gap: 10 }}>
          <Text variant="heading">
            {f.partnerName} · {f.status}
          </Text>
          <Text>{f.messagePreview}</Text>
          <Text>{f.matchedReasons.join(", ")}</Text>
          {f.status === "open" ? (
            <>
              {field(f.id, "Review note")}
              {button("Confirm violation", () =>
                confirm(
                  "Confirm violation?",
                  { flagId: f.id, status: "confirmed_violation", reviewNote: v[f.id] },
                  "PATCH",
                ),
              )}
              {button("False positive", () =>
                confirm(
                  "Mark as false positive?",
                  { flagId: f.id, status: "false_positive", reviewNote: v[f.id] },
                  "PATCH",
                ),
              )}
            </>
          ) : null}
        </Card>
      ))}
      {tab === "Rules" ? (
        <Card style={{ gap: 12 }}>
          {field("name", "Rule name")}
          {choices("ruleType", ["keyword", "regex", "allowlist"])}
          {field("pattern", "Pattern")}
          {choices("action", ["warn_and_flag", "redact_and_warn", "block_message"])}
          {field("sample", "Sample message")}
          {button(
            "Test without saving",
            () =>
              run.mutate({
                url: "/api/admin/moderation/test",
                method: "POST",
                body: {
                  sampleText: v.sample,
                  draftPattern: v.pattern,
                  draftRuleType: v.ruleType,
                  draftAction: v.action,
                },
              }),
            !v.sample,
          )}
          {admin
            ? button(
                "Create rule",
                () =>
                  confirm("Add rule?", {
                    name: v.name,
                    pattern: v.pattern,
                    ruleType: v.ruleType,
                    action: v.action,
                  }),
                !v.pattern || !v.name,
              )
            : null}
        </Card>
      ) : null}
      {data.rules?.map((r) => (
        <Card key={r.id} style={{ gap: 8 }}>
          <Text variant="heading">{r.name}</Text>
          <Text>
            {r.ruleType} · {r.pattern} · {r.action}
          </Text>
          {admin ? (
            <>
              {button(r.isActive ? "Disable" : "Enable", () =>
                confirm("Change rule status?", { isActive: !r.isActive }, "PATCH", root + "/" + r.id),
              )}
              {field(r.id, "Replacement pattern")}
              {button(
                "Update pattern",
                () => confirm("Replace pattern?", { pattern: v[r.id] }, "PATCH", root + "/" + r.id),
                !v[r.id],
              )}
              {button("Delete rule", () =>
                confirm("Delete " + r.name + "?", undefined, "DELETE", root + "/" + r.id),
              )}
            </>
          ) : null}
        </Card>
      ))}
      {data.items?.map((p) => {
        const target = { partnerId: p.partnerId, partnerType: p.partnerType };
        return (
          <Card key={p.id} style={{ gap: 10 }}>
            <Text variant="heading">{p.partnerName}</Text>
            <Text selectable>{p.contactPhone}</Text>
            <Text>
              Balance ETB {p.balanceEtb} · Minimum top-up ETB {p.minRequiredTopupEtb}
            </Text>
            {field(p.id, "Call notes or adjustment reason")}
            {button("Log call", () => confirm("Save call?", { ...target, notes: v[p.id] }), !v[p.id])}
            {button(
              "Log and send reminder",
              () =>
                confirm("Send reminder to " + p.partnerName + "?", {
                  ...target,
                  notes: v[p.id],
                  sendReminder: true,
                }),
              !v[p.id],
            )}
            {field("amount" + p.id, "Credit adjustment (ETB)")}
            {button(
              "Adjust credit",
              () =>
                confirm(
                  "Adjust " + p.partnerName + " by ETB " + v["amount" + p.id] + "?",
                  {
                    ...target,
                    amountEtb: Number(v["amount" + p.id]),
                    note: v[p.id],
                    entryType: "admin_adjustment",
                  },
                  "POST",
                  "/api/credits/adjust",
                ),
              !v[p.id]?.trim() || !Number.isSafeInteger(+v["amount" + p.id]) || !+v["amount" + p.id],
            )}
          </Card>
        );
      })}
      {tab === "Commissions" && admin ? (
        <Card style={{ gap: 12 }}>
          {choices("partnerType", ["venue", "vendor"])}
          {field("category", "Category")}
          {choices("commissionType", ["fixed", "percentage"])}
          {field("commissionValue", "Commission")}
          {field("minPriceFloorPct", "Minimum price floor (%)")}
          {button(
            "Save category",
            () =>
              confirm(
                "Update " + v.category + " commission?",
                {
                  partnerType: v.partnerType,
                  category: v.category,
                  commissionType: v.commissionType,
                  commissionValue: +v.commissionValue,
                  minPriceFloorPct: +v.minPriceFloorPct,
                },
                "PUT",
              ),
            !v.category ||
              !v.commissionValue ||
              !v.minPriceFloorPct ||
              ![+v.commissionValue, +v.minPriceFloorPct].every(Number.isFinite),
          )}
        </Card>
      ) : null}
      {data.configs?.map((c) => (
        <Card key={c.id}>
          <Text variant="heading">
            {c.partnerType} · {c.category}
          </Text>
          <Text>
            {c.commissionValue} {c.commissionType} · Floor {c.minPriceFloorPct}%
          </Text>
          {admin
            ? button("Remove override", () =>
                confirm(
                  "Remove " + c.category + " override?",
                  undefined,
                  "DELETE",
                  root + "?id=" + encodeURIComponent(c.id),
                ),
              )
            : null}
        </Card>
      ))}
      {[data.threads, data.items, data.configs, data.rules, data.flags].some((list) => list?.length === 0) ? (
        <Notice>No results</Notice>
      ) : null}
      {tab !== "Account recovery" ? button("Refresh", () => void q.refetch(), q.isFetching) : null}
    </>
  );
}
