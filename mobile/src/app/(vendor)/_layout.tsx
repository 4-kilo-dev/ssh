import { useT } from "@/i18n";
import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { useAuth } from "@/auth/AuthProvider";
import { usePartnerInquiries } from "@/features/partner/inquiries";
import { tabIcon } from "@/features/tabIcon";
import { useCurrentVendor } from "@/features/vendor/useCurrentVendor";
import { colors } from "@/theme";
import { HOME, sideOf } from "@/utils/roles";

/** Vendor tabs: Business · Inquiries · Billing. */
export default function VendorTabs() {
  const t = useT();
  const { account } = useAuth();
  const side = sideOf(account);
  const { mine, vendor } = useCurrentVendor();
  // Hide Inquiries and Billing only once we know there is no business yet (hiding while loading breaks direct links).
  const noBusiness = mine.isSuccess && !vendor;
  const inquiries = usePartnerInquiries(vendor?.id);
  if (side !== "vendor") return <Redirect href={HOME[side]} />;

  const fresh = vendor ? (inquiries.data ?? []).filter((i) => i.status === "new").length : 0;
  const hidden = { href: null } as const;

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
      <Tabs.Screen name="listing" options={{ title: t("s_business"), tabBarIcon: tabIcon("storefront-outline", "storefront") }} />
      <Tabs.Screen
        name="inquiries"
        options={{
          title: t("s_inquiries"),
          tabBarIcon: tabIcon("chatbubbles-outline", "chatbubbles"),
          tabBarBadge: fresh > 0 ? fresh : undefined,
          ...(noBusiness ? hidden : {}),
        }}
      />
      <Tabs.Screen name="billing" options={{ title: t("s_billing"), tabBarIcon: tabIcon("card-outline", "card"), ...(noBusiness ? hidden : {}) }} />
    </Tabs>
  );
}
