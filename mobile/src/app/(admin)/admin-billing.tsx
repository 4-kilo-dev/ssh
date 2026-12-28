import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminApi, type AdminSubscription } from "@/api/admin";
import {
  AdminPage,
  adminKeys,
  adminStyles,
  Choices,
  Detail,
  etb,
  human,
  useAdminAction,
  useSuperAdmin,
  when,
} from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Card, Notice } from "@/ui/Layout";
import { Text } from "@/ui/Text";

function SubscriptionCard({ item }: { item: AdminSubscription }) {
  const superAdmin = useSuperAdmin();
  const action = useAdminAction();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(item.status);
  const allowed: AdminSubscription["status"][] = superAdmin
    ? ["onboarding_grace", "active", "past_due", "suspended"]
    : ["onboarding_grace", "past_due"];
  return (
    <Card style={adminStyles.card}>
      <Text variant="heading">{item.partnerName}</Text>
      <Text>
        {human(item.partnerType)} · {human(item.status)} · {etb(item.annualFeeEtb)}
      </Text>
      <Detail label="Current period ends" value={when(item.currentPeriodEnd)} />
      <Button
        title={open ? "Close subscription" : "Manage subscription"}
        variant="secondary"
        compact
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <>
          {action.feedback}
          <Choices label="Subscription status" value={status} values={allowed} onChange={setStatus} />
          {!superAdmin ? (
            <Text variant="caption">Manual activation and suspension require Super Admin.</Text>
          ) : null}
          <Button
            title="Update subscription"
            loading={action.busy}
            disabled={status === item.status || !allowed.includes(status)}
            onPress={() =>
              action.confirm(
                "Update subscription?",
                `${item.partnerName}: ${human(status)}. This may change listing visibility and renew the subscription period.`,
                () =>
                  adminApi.setSubscription({
                    partnerType: item.partnerType,
                    partnerId: item.partnerId,
                    status,
                  }),
              )
            }
          />
        </>
      ) : null}
    </Card>
  );
}
export default function AdminBilling() {
  const [search, setSearch] = useState("");
  const subscriptions = useQuery({ queryKey: adminKeys("subscriptions"), queryFn: adminApi.subscriptions });
  const visible = (subscriptions.data ?? []).filter((s) =>
    s.partnerName.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <AdminPage title="Subscriptions" query={subscriptions}>
      <Field label="Search partners" value={search} onChangeText={setSearch} />
      {visible.length ? (
        visible.map((item) => <SubscriptionCard key={item.id + item.status} item={item} />)
      ) : (
        <Notice>No matching subscriptions.</Notice>
      )}
    </AdminPage>
  );
}
