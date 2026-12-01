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
  const {account} = useAuth();
  const client = useQueryClient();
  const errorMessage = useErrorMessage();
  const query = useQuery({queryKey: ["venuePayoutAccounts", account?.id, venueId], queryFn: () => partnerApi.payoutAccounts(venueId)});
  const [editing, setEditing] = useState<PayoutAccount | "new" | null>(null);
  const invalidate = () => client.invalidateQueries({queryKey: ["venuePayoutAccounts"]});
  const remove = useMutation({mutationFn: (id: string) => partnerApi.deletePayoutAccount(venueId, id), onSuccess: invalidate});
  return <Panel title="Payout accounts">
    <Notice>Account verification is handled by operations. Changing account details may require a new verification.</Notice>
    {canOwn ? <Button title="Add payout account" icon="add" compact onPress={() => setEditing("new")} /> : <Text>Only venue owners can change payout accounts.</Text>}
    {query.isPending ? <LoadingView /> : query.isError ? <ErrorView error={query.error} onRetry={() => query.refetch()} /> : !query.data.length ? <Text>No payout accounts.</Text> : query.data.map(p => <Card key={p.id} style={{gap: space.sm}}>
      <Text variant="label">{p.accountHolderName} · {p.provider.toUpperCase()}</Text><Text selectable>{p.accountNumber}</Text>
      {p.merchantCode ? <Text selectable>Merchant code: {p.merchantCode}</Text> : null}<Text variant="caption">{p.verified ? "Verified" : "Not verified"}{p.isPrimary ? " · Primary account" : ""}</Text>
      {canOwn ? <View style={layout.wrap}><Button title="Edit" compact variant="secondary" onPress={() => setEditing(p)} /><Button title="Delete" compact variant="danger" disabled={remove.isPending} onPress={() => Alert.alert("Delete payout account?", "Check that another account is available for future payouts.", [{text: "Cancel", style: "cancel"}, {text: "Delete", style: "destructive", onPress: () => remove.mutate(p.id)}])} /></View> : null}
    </Card>)}
    {remove.isError ? <Notice tone="danger">{errorMessage(remove.error)}</Notice> : null}
    {editing && canOwn ? <AccountForm key={editing === "new" ? "new" : editing.id} venueId={venueId} initial={editing === "new" ? undefined : editing} onCancel={() => setEditing(null)} onSaved={async () => {setEditing(null); await invalidate();}} /> : null}
  </Panel>;
}

function AccountForm({venueId, initial, onSaved, onCancel}: {venueId: string; initial?: PayoutAccount; onSaved: () => Promise<void>; onCancel: () => void}) {
  const [provider, setProvider] = useState<PayoutAccountInput["provider"]>(initial?.provider ?? "cbe");
  const [name, setName] = useState(initial?.accountHolderName ?? "");
  const [number, setNumber] = useState(initial?.accountNumber ?? "");
  const [code, setCode] = useState(initial?.merchantCode ?? "");
  const [primary, setPrimary] = useState(initial?.isPrimary ?? true);
  const [error, setError] = useState<string | null>(null);
  const errorMessage = useErrorMessage();
  const save = useMutation({mutationFn: () => partnerApi.savePayoutAccount(venueId, {provider, accountHolderName: name.trim(), accountNumber: number.trim(), merchantCode: code.trim() || null, isPrimary: primary}, initial?.id), onSuccess: onSaved});
  const submit = () => {if (!name.trim() || !number.trim()) {setError("Enter the account holder and account number."); return;} setError(null); save.mutate();};
  return <Card style={{gap: space.sm}}><Text variant="heading">{initial ? "Edit payout account" : "New payout account"}</Text>
    <View style={layout.wrap}>{(["cbe", "telebirr"] as const).map(p => <Chip key={p} label={p.toUpperCase()} selected={provider === p} onPress={() => setProvider(p)} />)}</View>
    <Field label="Account holder" value={name} onChangeText={setName} /><Field label="Account number" value={number} onChangeText={setNumber} keyboardType="phone-pad" /><Field label="Merchant code (optional)" value={code} onChangeText={setCode} autoCapitalize="none" />
    <Chip label="Primary account" selected={primary} onPress={() => setPrimary(!primary)} />
    {error || save.isError ? <Notice tone="danger">{error ?? errorMessage(save.error)}</Notice> : null}
    <Button title="Save account" loading={save.isPending} onPress={submit} /><Button title="Cancel" variant="ghost" disabled={save.isPending} onPress={onCancel} />
  </Card>;
}
