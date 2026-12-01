import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminApi } from "@/api/admin";
import { AdminPage, adminKeys, Detail, useSuperAdmin, when, adminStyles } from "@/ui/Admin";
import { Field } from "@/ui/Field";
import { Button } from "@/ui/Button";
import { Card, Notice } from "@/ui/Layout";
import { Text } from "@/ui/Text";

export default function AdminAudit() {
  const superAdmin = useSuperAdmin(); const [action, setAction] = useState(""); const [targetType, setTargetType] = useState(""); const [actorId, setActorId] = useState("");
  const [filters, setFilters] = useState({ action: "", targetType: "", actorId: "" });
  const list = useQuery({ queryKey: adminKeys("audit", filters), queryFn: () => adminApi.audit(filters), enabled: superAdmin });
  return <AdminPage title="Audit log" query={list} superOnly><Card><Field label="Action" value={action} onChangeText={setAction} placeholder="payment.approved" autoCapitalize="none" /><Field label="Target type" value={targetType} onChangeText={setTargetType} autoCapitalize="none" /><Field label="Actor account ID" value={actorId} onChangeText={setActorId} autoCapitalize="none" /><Button title="Apply filters" onPress={() => setFilters({ action: action.trim(), targetType: targetType.trim(), actorId: actorId.trim() })} /></Card><Text variant="caption">Latest up to 200 events. This history is read-only.</Text>
    {list.data?.length ? list.data.map(entry => <Card key={entry.id} style={adminStyles.card}><Text variant="heading">{entry.action}</Text><Text variant="caption">{when(entry.createdAt)}</Text><Detail label="Target" value={`${entry.targetType} · ${entry.targetId}`} /><Detail label="Actor" value={entry.actorId ?? "System"} />{Object.entries(entry.metadata ?? {}).map(([key, value]) => <Detail key={key} label={key} value={typeof value === "object" ? JSON.stringify(value) : String(value)} />)}</Card>) : <Notice>No matching audit events.</Notice>}
  </AdminPage>;
}
