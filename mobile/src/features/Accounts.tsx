import { useRouter } from "expo-router";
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
import { creditApi, receivingAccountApi } from "@/api/endpoints";
import type { ReceivingAccount } from "@/api/types";

export function Accounts({ partnerType, partnerId }: { partnerType: "vendor" | "venue"; partnerId: string }) {
  const { account } = useAuth();
  const router = useRouter();
  const key = [partnerType, partnerId, account?.id];
  const q = useQuery({
    queryKey: ["receiving", ...key],
    queryFn: () => receivingAccountApi.list(partnerType, partnerId),
  });
  const credit = useQuery({
    queryKey: ["credit-wallet", ...key],
    queryFn: () => creditApi.wallet(partnerType, partnerId),
  });
  const [item, edit] = useState<ReceivingAccount>();
  const [provider, choose] = useState("cbe"),
    [bank, bankName] = useState(""),
    [holder, name] = useState(""),
    [number, set] = useState("");
  const [primary, toggle] = useState(false);
  function select(a?: ReceivingAccount) {
    edit(a);
    choose(a?.provider ?? "cbe");
    bankName(a?.bankName ?? "");
    name(a?.accountHolderName ?? "");
    set(a?.accountNumber ?? "");
    toggle(!!a?.isPrimary);
  }
  const save = useMutation({
    mutationFn: (remove?: string) =>
      api("/api/receiving-accounts" + (remove || item ? "/" + encodeURIComponent(remove || item!.id) : ""), {
        method: remove ? "DELETE" : item ? "PATCH" : "POST",
        body: remove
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
      select();
      await q.refetch();
    },
  });
  return (
    <Card style={{ gap: 12 }}>
      <Text variant="heading">Credit balance</Text>
      {credit.isPending ? (
        <LoadingView />
      ) : credit.isError ? (
        <ErrorView error={credit.error} onRetry={credit.refetch} />
      ) : credit.data.wallet ? (
        <Text>
          ETB {credit.data.wallet.balanceEtb} · {credit.data.wallet.isCreditListed ? "Listed" : "Unlisted"}
        </Text>
      ) : (
        <Text>No wallet found</Text>
      )}
      {credit.data?.config ? (
        <>
          <Text>
            Minimum top-up ETB {credit.data.config.minRequiredTopupEtb} · Relisting balance ETB{" "}
            {credit.data.config.relistingFloorEtb}
          </Text>
          <Button
            title="Top up credits"
            onPress={() =>
              router.push({
                pathname: "/payment",
                params: {
                  partnerType,
                  partnerId,
                  purpose: "credit_topup",
                  amountEtb: String(credit.data.config!.minRequiredTopupEtb),
                },
              })
            }
          />
        </>
      ) : null}
      <Text variant="label">Credit history</Text>
      {credit.data?.ledger?.map((e) => (
        <Text key={e.id}>
          {new Date(e.createdAt).toLocaleDateString()} · {e.entryType.replaceAll("_", " ")} · ETB{" "}
          {e.amountEtb} · Balance {e.balanceAfterEtb}
        </Text>
      ))}
      {credit.data?.subscriptionLocked ? <Notice tone="warning">Subscription renewal required</Notice> : null}
      <Text variant="heading">Receiving accounts</Text>
      {q.isPending ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorView error={q.error} onRetry={q.refetch} />
      ) : (
        <>
          {!q.data.length ? <Text>No receiving accounts yet</Text> : null}
          {q.data.map((a) => (
            <View key={a.id}>
              <Text>
                {a.bankName || a.provider} · {a.accountHolderName} · {a.accountNumber}
                {a.isPrimary ? " · Primary" : ""}
              </Text>
              <View style={layout.wrap}>
                <Chip label="Edit" selected={item?.id === a.id} onPress={() => select(a)} />
                <Chip
                  label="Remove"
                  selected={false}
                  onPress={() =>
                    Alert.alert("Remove account?", a.accountNumber, [
                      { text: "Cancel" },
                      { text: "Remove", style: "destructive", onPress: () => save.mutate(a.id) },
                    ])
                  }
                />
              </View>
            </View>
          ))}
          <View style={layout.wrap}>
            {["cbe", "telebirr", "awash", "abyssinia", "dashen", "other_bank"].map((p) => (
              <Chip
                key={p}
                label={p.replace("_", " ").toUpperCase()}
                selected={p === provider}
                onPress={() => choose(p)}
              />
            ))}
          </View>
          {provider === "other_bank" ? <Field label="Bank" value={bank} onChangeText={bankName} /> : null}
          <Field label="Account holder" value={holder} onChangeText={name} />
          <Field label="Account number" value={number} onChangeText={set} keyboardType="number-pad" />
          <Chip label="Primary account" selected={primary} onPress={() => toggle(!primary)} />
          <Button
            title={item ? "Save account" : "Add account"}
            disabled={
              save.isPending ||
              !holder.trim() ||
              !number.trim() ||
              (provider === "other_bank" && !bank.trim())
            }
            onPress={() => save.mutate(undefined)}
          />
          {item ? <Button title="Cancel" variant="secondary" onPress={() => select()} /> : null}
          {save.error ? <Notice tone="danger">{save.error.message}</Notice> : null}
        </>
      )}
    </Card>
  );
}
