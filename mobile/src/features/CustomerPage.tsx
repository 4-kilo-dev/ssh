import type { ReactNode } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { useAuth } from "@/auth/AuthProvider";
import { usePullRefresh } from "@/api/queries";
import { layout } from "@/ui/Layout";
import { EmptyState } from "@/ui/States";
import { space } from "@/theme";

/** Personal screens share a sign-in gate and native refresh/back navigation. */
export function CustomerPage({ title, children, refresh }: { title: string; children: ReactNode; refresh?: () => Promise<unknown> }) {
  const { account } = useAuth();
  const router = useRouter();
  const pull = usePullRefresh(refresh ?? (() => Promise.resolve()));
  return <View style={layout.screen}>
    <Stack.Screen options={{ title, headerShown: true }} />
    {!account ? <EmptyState icon="person-outline" title="Sign in to continue" body="Use the same account as the website to see your bookings, payments and saved places." actionLabel="Sign in" onAction={() => router.push("/sign-in")} /> :
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 60, flexGrow: 1 }} refreshControl={refresh ? <RefreshControl {...pull} /> : undefined}>{children}</ScrollView>}
  </View>;
}
