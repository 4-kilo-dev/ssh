import { Fragment, type ReactNode } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import Constants from "expo-constants";
import { useRouter, type Href } from "expo-router";
import { useAuth } from "@/auth/AuthProvider";
import { useLocale, type Locale } from "@/i18n";
import { colors, radius, space } from "@/theme";
import { Button } from "@/ui/Button";
import { Icon, type IconName } from "@/ui/Icon";
import { Avatar } from "@/ui/Layout";
import { Segmented } from "@/ui/Segmented";
import { Text } from "@/ui/Text";
import { formatPhone } from "@/utils/phone";
import { sideOf } from "@/utils/roles";

type Link = { icon: IconName; title: string; href: Href };

/** Account: profile, grouped links, language, sign out. Guests get Sign in / Create account. */
export default function Me() {
  const { t, locale, setLocale } = useLocale();
  const router = useRouter();
  const { account, signOut } = useAuth();

  const isCustomer = sideOf(account) === "customer";
  // Event-planning links only make sense for customers; partners and admins get account basics.
  const accountLinks: Link[] = [
    ...(isCustomer
      ? ([
          { icon: "balloon-outline", title: t("myEventTitle"), href: "/my-event" },
          { icon: "heart-outline", title: t("savedPlaces"), href: "/saved" },
          { icon: "card-outline", title: t("paymentHistory"), href: "/payments" },
          { icon: "chatbubbles-outline", title: t("vendorInquiriesTitle"), href: "/vendor-inquiries" },
        ] as Link[])
      : []),
    { icon: "notifications-outline", title: t("s_notifications"), href: "/notifications" },
    { icon: "key-outline", title: t("changePasswordButton"), href: "/change-password" },
  ];

  const help: Link[] = [
    { icon: "help-buoy-outline", title: t("help"), href: "/support" },
    ...(account ? [{ icon: "receipt-outline" as IconName, title: t("s_support_tickets"), href: "/tickets" as Href }] : []),
    ...(isCustomer ? [{ icon: "business-outline" as IconName, title: t("s_list_your_venue"), href: "/venue-apply" as Href }] : []),
    { icon: "document-text-outline", title: t("s_faq_terms_and_privacy"), href: "/information" },
    { icon: "mail-outline", title: t("s_contact_us"), href: "/contact" },
  ];

  const confirmSignOut = () =>
    Alert.alert(t("signOutConfirm"), undefined, [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("signOut"),
        style: "destructive",
        onPress: async () => {
          await signOut();
          if (router.canDismiss()) router.dismissAll();
          router.replace("/");
        },
      },
    ]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {account ? (
        <Pressable
          onPress={() => router.push("/profile")}
          accessibilityRole="button"
          accessibilityLabel={`${account.name}, ${t(`role_${account.role}`)}. ${t("s_profile_and_preferences")}`}
          style={({ pressed }) => [styles.profile, pressed && styles.pressed]}
        >
          <Avatar name={account.name} size={64} />
          <View style={styles.flex}>
            <Text variant="heading" numberOfLines={1}>
              {account.name}
            </Text>
            <Text color={colors.muted}>{formatPhone(account.phone)}</Text>
            <View style={styles.rolePill}>
              <Text variant="caption" color={colors.teal} bold>
                {t(`role_${account.role}`)}
              </Text>
            </View>
          </View>
          <Icon name="chevron-forward" size={20} color={colors.muted} />
        </Pressable>
      ) : (
        <View style={styles.guest}>
          <View style={styles.guestIcon}>
            <Icon name="person-outline" size={28} color={colors.teal} />
          </View>
          <Text variant="heading" center>
            {t("signInTitle")}
          </Text>
          <Text center color={colors.muted}>
            {t("signInBody")}
          </Text>
          <Button title={t("signIn")} onPress={() => router.push("/sign-in")} style={styles.guestButton} />
          <Button title={t("createAccount")} variant="ghost" onPress={() => router.push("/sign-up")} />
        </View>
      )}

      {account ? <Group title={t("s_your_account")}>{rows(accountLinks, router.push)}</Group> : null}

      <Group title={t("language")}>
        <View style={styles.languageRow}>
          <Segmented<Locale>
            options={[
              { key: "en", label: t("s_english") },
              { key: "am", label: "አማርኛ" },
            ]}
            value={locale}
            onChange={setLocale}
            style={styles.segmented}
          />
        </View>
      </Group>

      <Group title={t("help")}>{rows(help, router.push)}</Group>

      {account ? (
        <Group>
          <Row icon="log-out-outline" title={t("signOut")} danger onPress={confirmSignOut} />
        </Group>
      ) : null}

      <Text variant="caption" center style={styles.version}>
        {t("appName")} · {t("version", { v: Constants.expoConfig?.version ?? "1.0.0" })}
      </Text>
    </ScrollView>
  );
}

function rows(links: Link[], go: (href: Href) => void) {
  return links.map((l, i) => (
    <Fragment key={String(l.href)}>
      {i > 0 ? <View style={styles.divider} /> : null}
      <Row icon={l.icon} title={l.title} onPress={() => go(l.href)} />
    </Fragment>
  ));
}

/** A titled white box holding rows. */
function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      {title ? (
        <Text variant="caption" bold style={styles.groupTitle}>
          {title.toUpperCase()}
        </Text>
      ) : null}
      <View style={styles.groupBox}>{children}</View>
    </View>
  );
}

function Row({ icon, title, onPress, danger }: { icon: IconName; title: string; onPress: () => void; danger?: boolean }) {
  const tint = danger ? colors.danger : colors.teal;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={[styles.rowIcon, { backgroundColor: danger ? colors.dangerBg : colors.tealSoft }]}>
        <Icon name={icon} size={18} color={tint} />
      </View>
      <Text style={styles.flex} color={danger ? colors.danger : colors.ink} numberOfLines={1}>
        {title}
      </Text>
      {danger ? null : <Icon name="chevron-forward" size={18} color={colors.muted} />}
    </Pressable>
  );
}

const ROW_ICON = 32;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: space.lg, paddingBottom: space.xxl, gap: space.xl },
  flex: { flex: 1 },
  pressed: { opacity: 0.85 },

  profile: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.lg,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  rolePill: {
    alignSelf: "flex-start",
    marginTop: space.xs,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.tealSoft,
  },

  guest: {
    alignItems: "center",
    gap: space.sm,
    padding: space.xl,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  guestIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.tealSoft,
    marginBottom: space.xs,
  },
  guestButton: { alignSelf: "stretch", marginTop: space.md },

  group: { gap: space.sm },
  groupTitle: { paddingHorizontal: space.xs, letterSpacing: 0.5 },
  groupBox: {
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: "hidden",
  },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56, paddingHorizontal: space.lg },
  rowPressed: { backgroundColor: colors.paper },
  rowIcon: { width: ROW_ICON, height: ROW_ICON, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  divider: { height: 1, backgroundColor: colors.line, marginLeft: space.lg + ROW_ICON + space.md },

  languageRow: { padding: space.sm },
  segmented: { marginHorizontal: 0, marginBottom: 0 },
  version: { marginTop: -space.sm },
});
