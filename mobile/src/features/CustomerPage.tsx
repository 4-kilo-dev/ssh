import type { ReactNode } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { useAuth } from "@/auth/AuthProvider";
import { usePullRefresh } from "@/api/queries";
import { useT } from "@/i18n";
import { colors } from "@/theme";
import { layout } from "@/ui/Layout";
import { EmptyState } from "@/ui/States";
import { work } from "@/ui/Work";

/** Personal screens share a sign-in gate and native refresh/back navigation. */
export function CustomerPage({ title, children, refresh }: { title: string; children: ReactNode; refresh?: () => Promise<unknown> }) {
  const t = useT();
  const { account } = useAuth();
  const router = useRouter();
  const pull = usePullRefresh(refresh ?? (() => Promise.resolve()));
  return (
    <View style={layout.screen}>
      <Stack.Screen options={{ title, headerShown: true }} />
      {!account ? (
        <EmptyState
          icon="person-outline"
          title={t("signInToContinue")}
          body={t("signInToContinueBody")}
          actionLabel={t("signIn")}
          onAction={() => router.push("/sign-in")}
        />
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[work.content, { flexGrow: 1 }]}
          refreshControl={refresh ? <RefreshControl {...pull} tintColor={colors.teal} /> : undefined}
        >
          {children}
        </ScrollView>
      )}
    </View>
  );
}
