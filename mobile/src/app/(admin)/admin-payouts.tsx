import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminApi, type AdminPayout } from "@/api/admin";
import { AdminPage, adminKeys, adminStyles, Choices, Detail, etb, human, useAdminAction, useSuperAdmin } from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Card, Notice } from "@/ui/Layout";
import { Text } from "@/ui/Text";

function PayoutCard({ payout }: { payout: AdminPayout }) {
  const superAdmin = useSuperAdmin(); const action = useAdminAction(); const [open, setOpen] = useState(false);
  const [reference, setReference] = useState(payout.transferReference ?? ""); const [provider, setProvider] = useState("cbe"); const [notes, setNotes] = useState("");
  const terminal = ["paid", "settled_at_gateway", "cancelled"].includes(payout.status);
  const save = (status: "processing" | "paid" | "cancelled") => action.confirm(`Mark payout ${human(status).toLowerCase()}?`, status === "paid" ? `Confirm ${etb(payout.netPayoutEtb)} was already transferred to ${payout.venueName}. This action records the transfer; it does not send money.` : `${payout.venueName} · ${etb(payout.netPayoutEtb)}`, () => adminApi.disburse(payout.id, { status, transferReference: reference.trim() || undefined, transferProvider: provider, notes: notes.trim() || undefined }));
  return <Card style={adminStyles.card}><Text variant="heading">{payout.venueName}</Text><Text>{etb(payout.netPayoutEtb)} · {human(payout.status)}</Text><Button title={open ? "Close payout" : "View payout"} compact variant="secondary" onPress={() => setOpen(!open)} />
    {open ? <><Detail label="Gross collected" value={etb(payout.grossCollectedEtb)} /><Detail label="Commission withheld" value={etb(payout.commissionWithheldEtb)} />{payout.destinationAccount ? <><Detail label="Destination" value={`${human(payout.destinationAccount.provider)} · ${payout.destinationAccount.accountNumber}`} /><Detail label="Account holder" value={payout.destinationAccount.accountHolderName} /></> : <Notice tone="warning">No destination account is attached to this payout. Verify the destination before recording a transfer.</Notice>}{action.feedback}
      {terminal ? <Detail label="Transfer reference" value={payout.transferReference} /> : <><Choices label="Transfer provider" value={provider} values={["cbe", "telebirr", "bank_transfer"]} onChange={setProvider} /><Field label="Transfer reference" value={reference} onChangeText={setReference} autoCapitalize="none" /><Field label="Notes" value={notes} onChangeText={setNotes} multiline /><Button title="Mark processing" variant="secondary" disabled={action.busy || payout.status === "processing"} onPress={() => save("processing")} />{superAdmin ? <><Button title="Record completed transfer" disabled={action.busy || !reference.trim()} onPress={() => save("paid")} /><Button title="Cancel payout" variant="danger" disabled={action.busy} onPress={() => save("cancelled")} /></> : <Notice>Only Super Admin can mark a payout paid or cancelled.</Notice>}</>}
    </> : null}
  </Card>;
}
export default function AdminPayouts() {
  const [filter, setFilter] = useState("pending_payout");
  const list = useQuery({ queryKey: adminKeys("payouts"), queryFn: adminApi.payouts });
  const visible = (list.data ?? []).filter(p => filter === "all" || p.status === filter);
  return <AdminPage title="Venue payouts" query={list}><Choices label="Status" value={filter} values={["pending_payout", "processing", "paid", "all"]} onChange={setFilter} />{visible.length ? visible.map(p => <PayoutCard key={`${p.id}:${p.status}`} payout={p} />) : <Notice>No payouts match this status.</Notice>}</AdminPage>;
}
