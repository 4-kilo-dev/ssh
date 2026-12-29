import { useT, type CopyKey } from "@/i18n";
import { StyleSheet, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { useAuth } from "@/auth/AuthProvider";
import { AdminPage, useSuperAdmin } from "@/ui/Admin";
import type { IconName } from "@/ui/Icon";
import { Avatar } from "@/ui/Layout";
import { Text } from "@/ui/Text";
import { Badge, ListRow, RowGroup } from "@/ui/Work";
import { colors, radius, space } from "@/theme";
import { formatPhone } from "@/utils/phone";

type Link = { icon: IconName; title: CopyKey; subtitle: CopyKey; href: Href; superOnly?: boolean };

// Copy keys, translated at render time.
const GROUPS: { title: CopyKey; links: Link[] }[] = [
  { title: "s_partners", links: [{ icon: "add-circle-outline", title: "s_onboard_a_venue", subtitle: "moreOnboardHint", href: "/admin-onboard" }] },
  { title: "opsTitle", links: [{ icon: "shield-half-outline", title: "opsTitle", subtitle: "moreOpsHint", href: "/operations" }] },
  {
    title: "moreTeamSupport",
    links: [
      { icon: "people-outline", title: "s_operations_team", subtitle: "moreTeamHint", href: "/admin-staff", superOnly: true },
      { icon: "help-buoy-outline", title: "s_support_tickets", subtitle: "moreTicketsHint", href: "/admin-tickets", superOnly: true },
      { icon: "time-outline", title: "s_audit_log", subtitle: "moreAuditHint", href: "/admin-audit", superOnly: true },
    ],
  },
  { title: "morePlatform", links: [{ icon: "options-outline", title: "s_settlement_settings", subtitle: "moreSettingsHint", href: "/admin-settings" }] },
];

export default function AdminMore() {
  const t = useT();
  const router = useRouter();
  const superAdmin = useSuperAdmin();
  const { account } = useAuth();
  return (
    <AdminPage title={t("s_more")} tab>
      {account ? (
        <View style={styles.profile}>
          <Avatar name={account.name} size={52} />
          <View style={styles.flex}>
            <Text variant="heading">{account.name}</Text>
            <Text variant="caption">{formatPhone(account.phone)}</Text>
          </View>
          <Badge text={t(superAdmin ? "role_super_admin" : "role_ops_admin")} tone="info" icon="shield-checkmark" />
        </View>
      ) : null}
      {GROUPS.map((g) => {
        const links = g.links.filter((l) => superAdmin || !l.superOnly);
        return links.length ? (
          <RowGroup key={g.title} title={t(g.title)}>
            {links.map((l) => (
              <ListRow key={String(l.href)} icon={l.icon} title={t(l.title)} subtitle={t(l.subtitle)} onPress={() => router.push(l.href)} />
            ))}
          </RowGroup>
        ) : null;
      })}
      <RowGroup title={t("meTitle")}>
        <ListRow icon="person-outline" title={t("s_profile_language_and_sign_out")} onPress={() => router.push("/me")} />
      </RowGroup>
    </AdminPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  profile: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
});
