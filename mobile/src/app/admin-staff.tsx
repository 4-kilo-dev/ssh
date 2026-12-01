import { useState } from "react";
import { Share } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { adminApi } from "@/api/admin";
import { API_URL } from "@/config";
import { AdminPage, adminKeys, adminStyles, Detail, useAdminAction, useSuperAdmin } from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Card, Notice } from "@/ui/Layout";
import { Text } from "@/ui/Text";

export default function AdminStaff() {
  const superAdmin = useSuperAdmin();
  const list = useQuery({ queryKey: adminKeys("staff"), queryFn: adminApi.staff, enabled: superAdmin });
  const action = useAdminAction();
  const [name, setName] = useState(""); const [phone, setPhone] = useState(""); const [telegramId, setTelegramId] = useState("");
  const [invite, setInvite] = useState<string | null>(null);
  const valid = name.trim().length >= 2 && phone.trim().length >= 9;
  return <AdminPage title="Operations team" query={list} superOnly>
    {action.feedback}
    <Card>
      <Text variant="heading">Invite an operations colleague</Text>
      <Field label="Full name" value={name} onChangeText={setName} />
      <Field label="Phone number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+251…" />
      <Field label="Telegram ID (optional)" value={telegramId} onChangeText={setTelegramId} keyboardType="number-pad" />
      <Button title="Create invitation" loading={action.busy} disabled={!valid} onPress={() => action.confirm("Invite operations staff?", `${name.trim()} will have operations access using ${phone.trim()}.`, async () => {
        const result = await adminApi.addStaff({ name: name.trim(), phone: phone.trim(), ...(telegramId.trim() ? { telegramId: telegramId.trim() } : {}) });
        setInvite(result.inviteUrl ? new URL(result.inviteUrl, API_URL).toString() : null);
        setName(""); setPhone(""); setTelegramId("");
      }, "Staff account saved. Share the password setup link directly with the colleague if one was issued.")} />
    </Card>
    {invite ? <Card style={adminStyles.card}><Text variant="heading">Password setup invitation</Text><Notice>This private link grants password setup. Share it only with the invited colleague.</Notice><Text selectable>{invite}</Text><Button title="Share invitation" variant="secondary" onPress={() => void Share.share({ message: invite }).catch(() => {})} /></Card> : null}
    {!list.data?.length ? <Notice>No operations staff accounts yet.</Notice> : list.data.map(person => <Card key={person.id} style={adminStyles.card}>
      <Text variant="heading">{person.name}</Text><Detail label="Phone" value={person.phone} />
      <Text>{person.isActive ? "Active" : "Disabled"}{person.needsPasswordSetup ? " · Password setup pending" : ""}</Text>
      <Button title={person.isActive ? "Disable access" : "Enable access"} variant={person.isActive ? "danger" : "secondary"} disabled={action.busy} onPress={() => action.confirm(person.isActive ? "Disable staff access?" : "Enable staff access?", person.isActive ? `${person.name}'s active sessions will be revoked.` : `${person.name} can sign in again.`, () => adminApi.setStaffActive(person.id, !person.isActive))} />
    </Card>)}
  </AdminPage>;
}
