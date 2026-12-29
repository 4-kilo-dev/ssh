import { useT } from "@/i18n";
import { ScrollView } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, type Href } from "expo-router";
import { accountApi } from "@/api/account";
import { useAuth } from "@/auth/AuthProvider";
import { Card, Notice, layout } from "@/ui/Layout";
import { Button } from "@/ui/Button";
import { Text } from "@/ui/Text";
import { LoadingView, ErrorView, EmptyState, useErrorMessage } from "@/ui/States";
import { space } from "@/theme";

// Backend links refer to web routes. Only navigate to known native equivalents.
export function notificationRoute(href: string | null): Href | null {
  if (!href || !href.startsWith("/") || href.startsWith("//")) return null;
  const path = href.split("?")[0];
  const linked = path.match(/^\/(my-bookings|my-inquiries|vendor\/inquiries)\/([\w-]+)$/);
  if (linked)
    return ((linked[1] === "my-bookings"
      ? "/booking/"
      : linked[1] === "my-inquiries"
        ? "/chat/"
        : "/vendor-inquiry/") + linked[2]) as Href;
  const detail = path.match(/^\/(venues|vendors|bookings)\/([\w-]+)$/);
  if (detail)
    return `/${({ venues: "venue", vendors: "vendor", bookings: "booking" } as Record<string, string>)[detail[1]]}/${detail[2]}` as Href;
  const routes: Record<string, Href> = {
    "/my-bookings": "/(customer)/bookings",
    "/my-inquiries": "/(customer)/chats",
    "/my-payments": "/payments",
    "/settings": "/me",
    "/manager/venue": "/(manager)/my-venue",
    "/vendor/fee-statements": "/(vendor)/listing",
    "/admin": "/(admin)/admin",
    "/my-event": "/my-event",
    "/my-event/bookings": "/(customer)/bookings",
    "/my-event/payments": "/payments",
    "/my-event/inquiries": "/vendor-inquiries",
    "/payments": "/payments",
    "/vendor/inquiries": "/partner-inquiries",
    "/support": "/tickets",
  };
  return routes[path] ?? null;
}
export default function Notifications() {
  const t = useT();
  const { account } = useAuth();
  const router = useRouter();
  const cache = useQueryClient();
  const message = useErrorMessage();
  const query = useQuery({
    queryKey: ["notifications", account?.id],
    queryFn: accountApi.notifications,
    enabled: !!account,
  });
  const read = useMutation({
    mutationFn: accountApi.markRead,
    onSuccess: () => cache.invalidateQueries({ queryKey: ["notifications"] }),
  });
  if (!account)
    return <Button title={t("s_sign_in_to_view_notifications")} onPress={() => router.push("/sign-in")} />;
  if (query.isPending) return <LoadingView />;
  if (query.error) return <ErrorView error={query.error} onRetry={() => query.refetch()} />;
  return (
    <ScrollView style={layout.screen} contentContainerStyle={{ padding: space.lg, gap: space.md }}>
      <Text variant="heading">Notifications · {query.data.unread} unread</Text>
      {query.data.unread > 0 ? (
        <Button title={t("s_mark_all_as_read")} loading={read.isPending} onPress={() => read.mutate(undefined)} />
      ) : null}
      {read.error ? <Notice tone="danger">{message(read.error)}</Notice> : null}
      {!query.data.notifications.length ? (
        <EmptyState icon="notifications-outline" title={t("s_you_re_all_caught_up")} />
      ) : null}
      {query.data.notifications.map((item) => (
        <Card key={item.id}>
          <Text variant="heading">
            {!item.readAt ? "• " : ""}
            {item.title}
          </Text>
          <Text>{item.body}</Text>
          <Text variant="caption">{new Date(item.createdAt).toLocaleString()}</Text>
          {notificationRoute(item.href) ? (
            <Button
              title={t("s_view_details")}
              variant="ghost"
              onPress={() => {
                if (!item.readAt) read.mutate([item.id]);
                router.push(notificationRoute(item.href)!);
              }}
            />
          ) : null}
          {!item.readAt ? (
            <Button
              title={t("s_mark_as_read")}
              variant="secondary"
              disabled={read.isPending}
              onPress={() => read.mutate([item.id])}
            />
          ) : null}
        </Card>
      ))}
    </ScrollView>
  );
}
