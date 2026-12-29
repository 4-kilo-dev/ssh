import { useState } from "react";
import { Alert, Switch, View } from "react-native";
import { useRouter } from "expo-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { creditApi, receivingAccountApi } from "@/api/endpoints";
import type { ReceivingAccount } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { isCopyKey, useT } from "@/i18n";
import { colors } from "@/theme";
import { Button } from "@/ui/Button";
import { Chip } from "@/ui/Chip";
import { Field } from "@/ui/Field";
import { Notice, layout } from "@/ui/Layout";
import { ErrorView } from "@/ui/States";
import { Text } from "@/ui/Text";
import { Badge, KeyValue, ListRow, RowGroup, SectionTitle, etb, label, work } from "@/ui/Work";

const PROVIDERS = ["cbe", "telebirr", "awash", "abyssinia", "dashen", "other_bank"] as const;
const HISTORY_PREVIEW = 5;

/** Credit wallet, credit history and the accounts customers pay into, for one venue or vendor. */
export function Accounts({ partnerType, partnerId }: { partnerType: "vendor" | "venue"; partnerId: string }) {
  const t = useT();
  const { account } = useAuth();
  const router = useRouter();
  const key = [partnerType, partnerId, account?.id];
  const accounts = useQuery({ queryKey: ["receiving", ...key], queryFn: () => receivingAccountApi.list(partnerType, partnerId) });
  const credit = useQuery({ queryKey: ["credit-wallet", ...key], queryFn: () => creditApi.wallet(partnerType, partnerId) });

  const [showAllHistory, setShowAllHistory] = useState(false);
  const [editing, setEditing] = useState<ReceivingAccount | "new" | null>(null);
  const [provider, setProvider] = useState<string>("cbe");
  const [bank, setBank] = useState("");
  const [holder, setHolder] = useState("");
  const [number, setNumber] = useState("");
  const [primary, setPrimary] = useState(false);

  const providerName = (p: string) => {
    const k = `provider_${p}`;
    return isCopyKey(k) ? t(k) : label(p);
  };
  const entryName = (type: string) => {
    const k = `ledger_${type}`;
    return isCopyKey(k) ? t(k) : label(type);
  };

  function open(target: ReceivingAccount | "new" | null) {
    const a = target && target !== "new" ? target : undefined;
    setEditing(target);
    setProvider(a?.provider ?? "cbe");
    setBank(a?.bankName ?? "");
    setHolder(a?.accountHolderName ?? "");
    setNumber(a?.accountNumber ?? "");
    setPrimary(Boolean(a?.isPrimary));
  }

  const current = editing && editing !== "new" ? editing : undefined;
  const save = useMutation({
    mutationFn: (removeId?: string) =>
      api("/api/receiving-accounts" + (removeId || current ? "/" + encodeURIComponent(removeId || current!.id) : ""), {
        method: removeId ? "DELETE" : current ? "PATCH" : "POST",
        body: removeId
          ? undefined
          : {
              partnerType,
              partnerId,
              provider,
              bankName: provider === "other_bank" ? bank.trim() : undefined,
              accountHolderName: holder.trim(),
              accountNumber: number.trim(),
              isPrimary: primary,
            },
      }),
    onSuccess: async () => {
      open(null);
      await accounts.refetch();
    },
  });
  const formComplete = Boolean(holder.trim() && number.trim() && (provider !== "other_bank" || bank.trim()));

  const wallet = credit.data?.wallet;
  const config = credit.data?.config;
  const ledger = credit.data?.ledger ?? [];
  const history = showAllHistory ? ledger : ledger.slice(0, HISTORY_PREVIEW);

  return (
    <>
      {credit.data?.subscriptionLocked ? <Notice tone="warning">{t("subscriptionRenewalRequired")}</Notice> : null}

      {credit.isError ? (
        <ErrorView error={credit.error} onRetry={credit.refetch} />
      ) : (
        <View style={work.stack}>
          <RowGroup title={t("creditsTitle")}>
            {credit.isPending ? (
              <ListRow title="…" />
            ) : wallet ? (
              <KeyValue
                label={t("creditBalance")}
                value={
                  <View style={layout.row}>
                    <Text variant="label">{etb(wallet.balanceEtb)}</Text>
                    <Badge text={wallet.isCreditListed ? t("creditListed") : t("creditHidden")} tone={wallet.isCreditListed ? "success" : "warning"} />
                  </View>
                }
              />
            ) : (
              <ListRow title={t("noWallet")} />
            )}
            {config ? <KeyValue label={t("minTopup")} value={etb(config.minRequiredTopupEtb)} /> : null}
            {config ? <KeyValue label={t("relistFloor")} value={etb(config.relistingFloorEtb)} /> : null}
          </RowGroup>
          {config ? (
            <Button
              title={t("topUpCredits")}
              icon="add-circle-outline"
              onPress={() =>
                router.push({
                  pathname: "/payment",
                  params: { partnerType, partnerId, purpose: "credit_topup", amountEtb: String(config.minRequiredTopupEtb) },
                })
              }
            />
          ) : null}

          <RowGroup
            title={t("creditHistory")}
            action={
              ledger.length > HISTORY_PREVIEW ? (
                <Button
                  title={showAllHistory ? t("showLess") : t("showAll")}
                  variant="ghost"
                  compact
                  onPress={() => setShowAllHistory((v) => !v)}
                />
              ) : undefined
            }
          >
            {history.length ? (
              history.map((e) => (
                <ListRow
                  key={e.id}
                  title={entryName(e.entryType)}
                  value={`${e.amountEtb > 0 ? "+" : "−"} ${etb(Math.abs(e.amountEtb))}`}
                  meta={`${new Date(e.createdAt).toLocaleDateString()} · ${t("creditBalance")} ${etb(e.balanceAfterEtb)}`}
                />
              ))
            ) : (
              <ListRow title={credit.isPending ? "…" : t("noCreditHistory")} />
            )}
          </RowGroup>
        </View>
      )}

      <View style={work.stack}>
        <SectionTitle>{t("receivingAccounts")}</SectionTitle>
        <Text variant="caption">{t("receivingAccountsHint")}</Text>
        {accounts.isError ? (
          <ErrorView error={accounts.error} onRetry={accounts.refetch} />
        ) : (
          <RowGroup>
            {(accounts.data ?? []).map((a) => (
              <ListRow
                key={a.id}
                icon="wallet-outline"
                title={a.accountHolderName}
                subtitle={`${a.bankName || providerName(a.provider)} · ${a.accountNumber}`}
                badge={a.isPrimary ? <Badge text={t("primaryBadge")} tone="success" icon="star" /> : undefined}
                onPress={() => open(a)}
              />
            ))}
            {editing ? null : <ListRow icon="add" title={t("addAccount")} onPress={() => open("new")} />}
            {!accounts.isPending && !accounts.data?.length && !editing ? <ListRow title={t("noReceivingAccounts")} /> : null}
          </RowGroup>
        )}

        {editing ? (
          <View style={work.stack}>
            <SectionTitle>{current ? t("editAccount") : t("addAccount")}</SectionTitle>
            <Text variant="label">{t("accountProvider")}</Text>
            <View style={layout.wrap}>
              {PROVIDERS.map((p) => (
                <Chip key={p} label={providerName(p)} selected={p === provider} onPress={() => setProvider(p)} />
              ))}
            </View>
            {provider === "other_bank" ? <Field label={t("bankNameLabel")} value={bank} onChangeText={setBank} /> : null}
            <Field label={t("accountHolder")} value={holder} onChangeText={setHolder} />
            <Field label={t("accountNumber")} value={number} onChangeText={setNumber} keyboardType="number-pad" />
            <View style={layout.row}>
              <Text style={layout.flex}>{t("primaryAccount")}</Text>
              <Switch
                value={primary}
                onValueChange={setPrimary}
                trackColor={{ true: colors.teal, false: colors.line }}
                accessibilityLabel={t("primaryAccount")}
              />
            </View>
            {save.error ? <Notice tone="danger">{save.error.message}</Notice> : null}
            <Button title={t("saveAccount")} loading={save.isPending} disabled={save.isPending || !formComplete} onPress={() => save.mutate(undefined)} />
            {!formComplete ? <Text variant="caption">{t("fillAccountFields")}</Text> : null}
            <View style={layout.row}>
              <Button title={t("cancel")} variant="ghost" compact style={layout.flex} onPress={() => open(null)} />
              {current ? (
                <Button
                  title={t("removeAccount")}
                  variant="danger"
                  compact
                  style={layout.flex}
                  disabled={save.isPending}
                  onPress={() =>
                    Alert.alert(t("removeAccountConfirm"), `${current.accountHolderName} · ${current.accountNumber}`, [
                      { text: t("cancel"), style: "cancel" },
                      { text: t("removeAccount"), style: "destructive", onPress: () => save.mutate(current.id) },
                    ])
                  }
                />
              ) : null}
            </View>
          </View>
        ) : null}
      </View>
    </>
  );
}
