import type { ReactNode } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { colors } from "@/theme";
import { BottomBar, IconButton, layout, TabHeader } from "./Layout";
import { ErrorView, LoadingView } from "./States";
import { work } from "./Work";

export type QueryState = { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown; isRefetching: boolean };

/**
 * Frame for the partner and admin work screens: header (tab title with a
 * profile button, or a stack title), loading / error states, pull to refresh,
 * and an optional action bar fixed to the bottom.
 */
export function WorkPage({
  title, children, query, tab, footer, notice,
}: {
  title: string; children: ReactNode; query?: QueryState; tab?: boolean; footer?: ReactNode;
  /** Shown instead of the content (e.g. a permission message). */
  notice?: ReactNode;
}) {
  const router = useRouter();
  return (
    <View style={layout.screen}>
      {tab ? (
        <TabHeader title={title} right={<IconButton icon="person-outline" label="My profile" onPress={() => router.push("/me")} />} />
      ) : (
        <Stack.Screen options={{ title }} />
      )}
      {notice ? (
        <View style={work.content}>{notice}</View>
      ) : query?.isPending ? (
        <LoadingView />
      ) : query?.isError ? (
        <ErrorView error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={work.content}
          refreshControl={
            query ? <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={colors.teal} /> : undefined
          }
        >
          {children}
        </ScrollView>
      )}
      {footer ? <BottomBar>{footer}</BottomBar> : null}
    </View>
  );
}
