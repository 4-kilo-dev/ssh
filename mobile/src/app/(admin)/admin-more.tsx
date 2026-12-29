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

type Link = { icon: IconName; title: string; subtitle: string; href: Href; superOnly?: boolean };

const GROUPS: { title: string; links: Link[] }[] = [
  {
    title: "Partners",
    links: [{ icon: "add-circle-outline", title: "Onboard a venue", subtitle: "Create a venue and invite its manager", href: "/admin-onboard" }],
  },
  {
    title: "Operations",
    links: [{ icon: "shield-half-outline", title: "Operations", subtitle: "Moderation, credit calls, commissions and recovery", href: "/operations" }],
  },
  {
    title: "Team and support",
    links: [
      { icon: "people-outline", title: "Operations team", subtitle: "Invite staff and manage access", href: "/admin-staff", superOnly: true },
      { icon: "help-buoy-outline", title: "Support tickets", subtitle: "Reply and record resolutions", href: "/admin-tickets", superOnly: true },
      { icon: "time-outline", title: "Audit log", subtitle: "History of admin changes", href: "/admin-audit", superOnly: true },
    ],
  },
  {
    title: "Platform",
    links: [{ icon: "options-outline", title: "Settlement settings", subtitle: "Commission, fees and receiving accounts", href: "/admin-settings" }],
  },
];

export default function AdminMore() {
  const router = useRouter();
  const superAdmin = useSuperAdmin();
  const { account } = useAuth();
  return (
    <AdminPage title="More" tab>
      {account ? (
        <View style={styles.profile}>
          <Avatar name={account.name} size={52} />
          <View style={styles.flex}>
            <Text variant="heading">{account.name}</Text>
            <Text variant="caption">{formatPhone(account.phone)}</Text>
          </View>
          <Badge text={superAdmin ? "Super Admin" : "Operations"} tone="info" icon="shield-checkmark" />
        </View>
      ) : null}
      {GROUPS.map((g) => {
        const links = g.links.filter((l) => superAdmin || !l.superOnly);
        return links.length ? (
          <RowGroup key={g.title} title={g.title}>
            {links.map((l) => (
              <ListRow key={String(l.href)} icon={l.icon} title={l.title} subtitle={l.subtitle} onPress={() => router.push(l.href)} />
            ))}
          </RowGroup>
        ) : null;
      })}
      <RowGroup title="Account">
        <ListRow icon="person-outline" title="Profile, language and sign out" onPress={() => router.push("/me")} />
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
