import { useT } from "@/i18n";
import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { useAuth } from "@/auth/AuthProvider";
import { num, useOverview } from "@/features/admin/data";
import { tabIcon } from "@/features/tabIcon";
import { colors } from "@/theme";
import { HOME, sideOf } from "@/utils/roles";

/** Admin tabs: Today · Partners · Money · More. Detail screens open on top of the tabs. */
export default function AdminTabs() {
  const t = useT();
  const { account } = useAuth();
  const side = sideOf(account);
  const overview = useOverview();
  if (side !== "admin") return <Redirect href={HOME[side]} />;

  const o = overview.data?.overview;
  const money = num(o, "pendingPaymentsCount");

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.teal,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line },
        tabBarLabelStyle: { fontSize: 12, fontWeight: "600" },
        tabBarBadgeStyle: { backgroundColor: colors.danger },
        sceneStyle: { backgroundColor: colors.paper },
      }}
    >
      <Tabs.Screen name="admin" options={{ title: t("today"), tabBarIcon: tabIcon("today-outline", "today") }} />
      <Tabs.Screen name="admin-partners" options={{ title: t("s_partners"), tabBarIcon: tabIcon("storefront-outline", "storefront") }} />
      <Tabs.Screen
        name="admin-money"
        options={{ title: t("money30"), tabBarIcon: tabIcon("wallet-outline", "wallet"), tabBarBadge: money > 0 ? money : undefined }}
      />
      <Tabs.Screen name="admin-more" options={{ title: t("s_more"), tabBarIcon: tabIcon("grid-outline", "grid") }} />
    </Tabs>
  );
}
