import { useState } from "react";
import { Share, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { adminApi } from "@/api/admin";
import { API_URL } from "@/config";
import { AdminPage, adminKeys, useAdminAction, useSuperAdmin } from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Notice, layout } from "@/ui/Layout";
import { Badge, ListRow, Paragraph, RowGroup, SectionTitle, work } from "@/ui/Work";
import { formatPhone } from "@/utils/phone";
import { space } from "@/theme";

export default function AdminStaff() {
  const superAdmin = useSuperAdmin();
  const list = useQuery({ queryKey: adminKeys("staff"), queryFn: adminApi.staff, enabled: superAdmin });
  const action = useAdminAction();
  const [inviting, setInviting] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [telegramId, setTelegramId] = useState("");
  const [invite, setInvite] = useState<string | null>(null);
  const valid = name.trim().length >= 2 && phone.trim().length >= 9;

  return (
    <AdminPage title="Operations team" query={list} superOnly>
      {action.feedback}
      {invite ? (
        <View style={work.stack}>
          <Notice tone="warning">This private link lets the colleague set a password. Share it only with them.</Notice>
          <RowGroup title="Password setup link">
            <Paragraph>{invite}</Paragraph>
          </RowGroup>
          <Button title="Share invitation" icon="share-outline" onPress={() => void Share.share({ message: invite }).catch(() => {})} />
        </View>
      ) : null}

      {inviting ? (
        <View style={work.stack}>
          <SectionTitle>Invite a colleague</SectionTitle>
          <Field label="Full name" value={name} onChangeText={setName} />
          <Field label="Phone number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="09…" />
          <Field label="Telegram ID (optional)" value={telegramId} onChangeText={setTelegramId} keyboardType="number-pad" />
          <View style={layout.row}>
            <Button title="Cancel" variant="ghost" compact style={layout.flex} onPress={() => setInviting(false)} />
            <Button
              title="Send invitation"
              compact
              style={layout.flex}
              loading={action.busy}
              disabled={!valid}
              onPress={() =>
                action.confirm(
                  "Invite to the operations team?",
                  `${name.trim()} will get operations access with ${phone.trim()}.`,
                  async () => {
                    const result = await adminApi.addStaff({ name: name.trim(), phone: phone.trim(), ...(telegramId.trim() ? { telegramId: telegramId.trim() } : {}) });
                    setInvite(result.inviteUrl ? new URL(result.inviteUrl, API_URL).toString() : null);
                    setName(""); setPhone(""); setTelegramId(""); setInviting(false);
                  },
                  "Colleague added."
                )
              }
            />
          </View>
        </View>
      ) : (
        <Button title="Invite a colleague" icon="person-add-outline" onPress={() => setInviting(true)} />
      )}

      <RowGroup title={`Team · ${list.data?.length ?? 0}`}>
        {list.data?.length ? (
          list.data.map((person) => (
            <View key={person.id}>
              <ListRow
                title={person.name}
                subtitle={formatPhone(person.phone)}
                badge={
                  <>
                    <Badge text={person.isActive ? "Active" : "Disabled"} tone={person.isActive ? "success" : "danger"} />
                    {person.needsPasswordSetup ? <Badge text="Password not set" tone="warning" /> : null}
                  </>
                }
              />
              <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>
                <Button
                  title={person.isActive ? "Turn off access" : "Turn on access"}
                  compact
                  variant={person.isActive ? "danger" : "secondary"}
                  disabled={action.busy}
                  onPress={() =>
                    action.confirm(
                      person.isActive ? "Turn off access?" : "Turn on access?",
                      person.isActive ? `${person.name} will be signed out everywhere.` : `${person.name} can sign in again.`,
                      () => adminApi.setStaffActive(person.id, !person.isActive)
                    )
                  }
                />
              </View>
            </View>
          ))
        ) : (
          <ListRow icon="people-outline" title="No operations staff yet" />
        )}
      </RowGroup>
    </AdminPage>
  );
}
