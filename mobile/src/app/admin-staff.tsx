import { useT } from "@/i18n";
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
  const t = useT();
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
    <AdminPage title={t("s_operations_team")} query={list} superOnly>
      {action.feedback}
      {invite ? (
        <View style={work.stack}>
          <Notice tone="warning">{t("s_this_private_link_lets_the_colleague")}</Notice>
          <RowGroup title={t("s_password_setup_link")}>
            <Paragraph>{invite}</Paragraph>
          </RowGroup>
          <Button title={t("s_share_invitation")} icon="share-outline" onPress={() => void Share.share({ message: invite }).catch(() => {})} />
        </View>
      ) : null}

      {inviting ? (
        <View style={work.stack}>
          <SectionTitle>Invite a colleague</SectionTitle>
          <Field label={t("name")} value={name} onChangeText={setName} />
          <Field label={t("phone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="09…" />
          <Field label={t("s_telegram_id_optional")} value={telegramId} onChangeText={setTelegramId} keyboardType="number-pad" />
          <View style={layout.row}>
            <Button title={t("cancel")} variant="ghost" compact style={layout.flex} onPress={() => setInviting(false)} />
            <Button
              title={t("s_send_invitation")}
              compact
              style={layout.flex}
              loading={action.busy}
              disabled={!valid}
              onPress={() =>
                action.confirm(
                  "Invite to the operations team?",
                  t("staffInviteBody", { name: name.trim(), phone: phone.trim() }),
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
        <Button title={t("s_invite_a_colleague")} icon="person-add-outline" onPress={() => setInviting(true)} />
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
                    {person.needsPasswordSetup ? <Badge text={t("s_password_not_set")} tone="warning" /> : null}
                  </>
                }
              />
              <View style={work.inset}>
                <Button
                  title={person.isActive ? "Turn off access" : "Turn on access"}
                  compact
                  variant={person.isActive ? "danger" : "secondary"}
                  disabled={action.busy}
                  onPress={() =>
                    action.confirm(
                      person.isActive ? "Turn off access?" : "Turn on access?",
                      t(person.isActive ? "staffOffBody" : "staffOnBody", { name: person.name }),
                      () => adminApi.setStaffActive(person.id, !person.isActive)
                    )
                  }
                />
              </View>
            </View>
          ))
        ) : (
          <ListRow icon="people-outline" title={t("s_no_operations_staff_yet")} />
        )}
      </RowGroup>
    </AdminPage>
  );
}
