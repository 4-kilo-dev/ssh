import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminApi, type AdminSubscription, type AdminStatement } from "@/api/admin";
import { AdminPage, adminKeys, adminStyles, Choices, Detail, etb, human, useAdminAction, useSuperAdmin, when } from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Card, Notice } from "@/ui/Layout";
import { Text } from "@/ui/Text";

function SubscriptionCard({ item }: { item: AdminSubscription }) {
  const superAdmin = useSuperAdmin(); const action = useAdminAction(); const [open, setOpen] = useState(false); const [status, setStatus] = useState(item.status);
  const allowed: AdminSubscription["status"][] = superAdmin ? ["onboarding_grace", "active", "past_due", "suspended"] : ["onboarding_grace", "past_due"];
  return <Card style={adminStyles.card}><Text variant="heading">{item.partnerName}</Text><Text>{human(item.partnerType)} · {human(item.status)} · {etb(item.annualFeeEtb)}</Text><Detail label="Current period ends" value={when(item.currentPeriodEnd)} /><Button title={open ? "Close subscription" : "Manage subscription"} variant="secondary" compact onPress={() => setOpen(!open)} />{open ? <>{action.feedback}<Choices label="Subscription status" value={status} values={allowed} onChange={setStatus} />{!superAdmin ? <Text variant="caption">Manual activation and suspension require Super Admin.</Text> : null}<Button title="Update subscription" loading={action.busy} disabled={status === item.status || !allowed.includes(status)} onPress={() => action.confirm("Update subscription?", `${item.partnerName}: ${human(status)}. This may change listing visibility and renew the subscription period.`, () => adminApi.setSubscription({ partnerType: item.partnerType, partnerId: item.partnerId, status }))} /></> : null}</Card>;
}
function StatementCard({ item }: { item: AdminStatement }) {
  const superAdmin = useSuperAdmin(); const action = useAdminAction(); const [open, setOpen] = useState(false);
  return <Card style={adminStyles.card}><Text variant="heading">{item.partnerName}</Text><Text>{human(item.partnerType)} · {human(item.status)}</Text><Detail label="Statement total" value={etb(item.totalAmountEtb)} /><Detail label="Paid" value={etb(item.paidAmountEtb)} /><Detail label="Outstanding" value={etb(Math.max(0, item.totalAmountEtb - item.paidAmountEtb))} /><Button title={open ? "Close statement" : "Manage statement"} compact variant="secondary" onPress={() => setOpen(!open)} />{open ? <>{action.feedback}{item.notes ? <Text>{item.notes}</Text> : null}{(["open", "overdue", ...(superAdmin ? ["paid", "waived"] : [])] as AdminStatement["status"][]).filter(status => status !== item.status).map(status => <Button key={status} title={`Mark ${human(status).toLowerCase()}`} variant={status === "waived" ? "danger" : "secondary"} disabled={action.busy} onPress={() => action.confirm("Update fee statement?", `${item.partnerName} · ${etb(item.totalAmountEtb)} → ${human(status)}.`, () => adminApi.setStatement(item.id, status))} />)}</> : null}</Card>;
}
export default function AdminBilling() {
  const [tab, setTab] = useState("subscriptions"); const [search, setSearch] = useState(""); const action = useAdminAction();
  const subscriptions = useQuery({ queryKey: adminKeys("subscriptions"), queryFn: adminApi.subscriptions });
  const statements = useQuery({ queryKey: adminKeys("statements"), queryFn: adminApi.statements });
  const venues = useQuery({ queryKey: adminKeys("venues"), queryFn: adminApi.venues });
  const [venueId, setVenueId] = useState("");
  const selected = venues.data?.find(v => v.id === venueId);
  const match = (name: string) => name.toLowerCase().includes(search.trim().toLowerCase());
  const visibleSubs = (subscriptions.data ?? []).filter(s => match(s.partnerName)); const visibleStatements = (statements.data ?? []).filter(s => match(s.partnerName));
  return <AdminPage title="Subscriptions & fees" query={tab === "subscriptions" ? subscriptions : statements}><Choices label="View" value={tab} values={["subscriptions", "statements"]} onChange={setTab} /><Field label="Search loaded partners" value={search} onChangeText={setSearch} />{action.feedback}
    {tab === "subscriptions" ? visibleSubs.length ? visibleSubs.map(item => <SubscriptionCard key={`${item.id}:${item.status}`} item={item} />) : <Notice>No matching subscriptions.</Notice> : <>
      <Card><Text variant="heading">Generate venue statement</Text><Text variant="caption">Collect unbilled commission entries into a fee statement.</Text>{venues.isError ? <Button title="Retry venue directory" variant="secondary" onPress={() => { void venues.refetch(); }} /> : venues.isPending ? <Text>Loading venues…</Text> : (venues.data ?? []).filter(v => match(v.name)).map(v => <Button key={v.id} compact title={`${venueId === v.id ? "✓ " : ""}${v.name}`} variant={venueId === v.id ? "primary" : "ghost"} onPress={() => setVenueId(v.id)} />)}<Button title="Generate statement from ledger" disabled={!selected || action.busy} onPress={() => selected && action.confirm("Generate fee statement?", selected.name, () => adminApi.generateStatement(selected.id), "Fee statement generated.")} /></Card>
      {visibleStatements.length ? visibleStatements.map(item => <StatementCard key={`${item.id}:${item.status}`} item={item} />) : <Notice>No matching fee statements.</Notice>}
    </>}
  </AdminPage>;
}
