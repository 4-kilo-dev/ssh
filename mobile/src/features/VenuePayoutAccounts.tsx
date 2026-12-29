import { useT } from "@/i18n";
import { useState } from "react";
import { Alert, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { partnerApi, type PayoutAccount, type PayoutAccountInput } from "@/api/partner";
import { useAuth } from "@/auth/AuthProvider";
import { Panel } from "./PartnerControls";
import { space } from "@/theme";
import { Button } from "@/ui/Button";
import { Chip } from "@/ui/Chip";
import { Field } from "@/ui/Field";
import { Card, Notice, layout } from "@/ui/Layout";
import { ErrorView, LoadingView, useErrorMessage } from "@/ui/States";
import { Text } from "@/ui/Text";

export function VenuePayoutAccounts({venueId, canOwn}: {venueId: string; canOwn: boolean}) {
  const t = useT();
  const {account} = useAuth();
  const client = useQueryClient();
  const errorMessage = useErrorMessage();
  const query = useQuery({queryKey: ["venuePayoutAccounts", account?.id, venueId], queryFn: () => partnerApi.payoutAccounts(venueId)});
  const [editing, setEditing] = useState<PayoutAccount | "new" | null>(null);
  const invalidate = () => client.invalidateQueries({queryKey: ["venuePayoutAccounts"]});
  const remove = useMutation({mutationFn: (id: string) => partnerApi.deletePayoutAccount(venueId, id), onSuccess: invalidate});
  return <Panel title={t("s_payout_accounts")}>
    <Notice>{t("s_account_verification_is_handled_by_o")}</Notice>
    {canOwn ? <Button title={t("s_add_payout_account")} icon="add" compact onPress={() => setEditing("new")} /> : <Text>{t("s_only_venue_owners_can_change_payout")}</Text>}
    {query.isPending ? <LoadingView /> : query.isError ? <ErrorView error={query.error} onRetry={() => query.refetch()} /> : !query.data.length ? <Text>{t("s_no_payout_accounts")}</Text> : query.data.map(p => <Card key={p.id} style={{gap: space.sm}}>
      <Text variant="label">{p.accountHolderName} · {p.provider.toUpperCase()}</Text><Text selectable>{p.accountNumber}</Text>
      {p.merchantCode ? <Text selectable>Merchant code: {p.merchantCode}</Text> : null}<Text variant="caption">{p.verified ? "Verified" : "Not verified"}{p.isPrimary ? " · Primary account" : ""}</Text>
      {canOwn ? <View style={layout.wrap}><Button title={t("edit")} compact variant="secondary" onPress={() => setEditing(p)} /><Button title={t("delete")} compact variant="danger" disabled={remove.isPending} onPress={() => Alert.alert(t("s_delete_payout_account"), t("s_check_that_another_account_is_availa"), [{text: t("cancel"), style: "cancel"}, {text: t("delete"), style: "destructive", onPress: () => remove.mutate(p.id)}])} /></View> : null}
    </Card>)}
    {remove.isError ? <Notice tone="danger">{errorMessage(remove.error)}</Notice> : null}
    {editing && canOwn ? <AccountForm key={editing === "new" ? "new" : editing.id} venueId={venueId} initial={editing === "new" ? undefined : editing} onCancel={() => setEditing(null)} onSaved={async () => {setEditing(null); await invalidate();}} /> : null}
  </Panel>;
}

function AccountForm({venueId, initial, onSaved, onCancel}: {venueId: string; initial?: PayoutAccount; onSaved: () => Promise<void>; onCancel: () => void}) {
  const t = useT();
  const [provider, setProvider] = useState<PayoutAccountInput["provider"]>(initial?.provider ?? "cbe");
  const [name, setName] = useState(initial?.accountHolderName ?? "");
  const [number, setNumber] = useState(initial?.accountNumber ?? "");
  const [code, setCode] = useState(initial?.merchantCode ?? "");
  const [primary, setPrimary] = useState(initial?.isPrimary ?? true);
  const [error, setError] = useState<string | null>(null);
  const errorMessage = useErrorMessage();
  const save = useMutation({mutationFn: () => partnerApi.savePayoutAccount(venueId, {provider, accountHolderName: name.trim(), accountNumber: number.trim(), merchantCode: code.trim() || null, isPrimary: primary}, initial?.id), onSuccess: onSaved});
  const submit = () => {if (!name.trim() || !number.trim()) {setError(t("s_enter_the_account_holder_and_account")); return;} setError(null); save.mutate();};
  return <Card style={{gap: space.sm}}><Text variant="heading">{initial ? "Edit payout account" : "New payout account"}</Text>
    <View style={layout.wrap}>{(["cbe", "telebirr"] as const).map(p => <Chip key={p} label={p.toUpperCase()} selected={provider === p} onPress={() => setProvider(p)} />)}</View>
    <Field label={t("accountHolder")} value={name} onChangeText={setName} /><Field label={t("accountNumber")} value={number} onChangeText={setNumber} keyboardType="phone-pad" /><Field label={t("s_merchant_code_optional")} value={code} onChangeText={setCode} autoCapitalize="none" />
    <Chip label={t("s_primary_account")} selected={primary} onPress={() => setPrimary(!primary)} />
    {error || save.isError ? <Notice tone="danger">{error ?? errorMessage(save.error)}</Notice> : null}
    <Button title={t("saveAccount")} loading={save.isPending} onPress={submit} /><Button title={t("cancel")} variant="ghost" disabled={save.isPending} onPress={onCancel} />
  </Card>;
}
