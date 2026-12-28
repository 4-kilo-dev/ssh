import { useQuery } from "@tanstack/react-query";
import { useRouter, type Href } from "expo-router";
import { adminApi } from "@/api/admin";
import { AdminPage, adminKeys, MetricCards, useSuperAdmin } from "@/ui/Admin";
import { Card, Notice } from "@/ui/Layout";
import { Text } from "@/ui/Text";

export default function AdminHome() {
  const router = useRouter();
  const superAdmin = useSuperAdmin();
  const overview = useQuery({ queryKey: adminKeys("overview"), queryFn: adminApi.overview });
  const destinations = [
    ["Operations", "Moderation, credit calls, commissions and recovery", "/operations"],
    ["Partners", "Venue directory, vendor applications and verification", "/admin-partners"],
    ["Onboard a venue", "Create a partner venue and invite its manager", "/admin-onboard"],
    ["Payment review", "Verify incoming payments against actual receipts", "/admin-payments"],
    ["Subscriptions", "Partner subscriptions and renewals", "/admin-billing"],
    ["Settlement settings", "Collection methods, commission and receiving accounts", "/admin-settings"],
    ...(superAdmin
      ? [
          ["Operations team", "Invite staff and manage account access", "/admin-staff"],
          ["Support tickets", "Review requests and record resolutions", "/admin-tickets"],
          ["Audit log", "Read the history of administrative changes", "/admin-audit"],
        ]
      : []),
  ];
  return (
    <AdminPage title={superAdmin ? "Administration" : "Operations"} home>
      <Notice>Manage the live platform from your account. Actions follow your server permissions.</Notice>
      {destinations.map(([title, subtitle, path]) => (
        <Card key={path} onPress={() => router.push(path as Href)} accessibilityLabel={title}>
          <Text variant="heading">{title}</Text>
          <Text variant="caption">{subtitle}</Text>
        </Card>
      ))}
      <Text variant="heading">Platform overview</Text>
      {overview.isPending ? (
        <Text>Loading metrics…</Text>
      ) : overview.isError ? (
        <Card onPress={() => overview.refetch()}>
          <Text>Metrics could not load. Tap to retry.</Text>
        </Card>
      ) : overview.data ? (
        <>
          <MetricCards data={overview.data.overview} />
          <Text variant="heading">Operations queues</Text>
          <MetricCards data={overview.data.opsMetrics} />
          {overview.data.superAdminMetrics ? (
            <>
              <Text variant="heading">Business performance</Text>
              <MetricCards data={overview.data.superAdminMetrics} />
            </>
          ) : null}
        </>
      ) : null}
    </AdminPage>
  );
}
