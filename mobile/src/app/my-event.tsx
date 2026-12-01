import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { customerApi, etb } from "@/api/customer";
import { useAuth } from "@/auth/AuthProvider";
import { CustomerPage } from "@/features/CustomerPage";
import { Card, Notice } from "@/ui/Layout";
import { Text } from "@/ui/Text";
import { Button } from "@/ui/Button";
import { ErrorView, LoadingView } from "@/ui/States";

export default function MyEventScreen() {
  const { account } = useAuth();
  const router = useRouter();
  const q = useQuery({ queryKey: ["myEvent", account?.id], queryFn: customerApi.kpis, enabled: Boolean(account) });
  const k = q.data;
  return <CustomerPage title="My event" refresh={q.refetch}>
    {q.isPending ? <LoadingView /> : q.isError || !k ? <ErrorView error={q.error} onRetry={q.refetch} /> : <>
      <Card><Text variant="title">{k.countdown.nextEventDays === null ? "Plan your next gathering" : `${k.countdown.nextEventDays} days to go`}</Text><Text>{k.countdown.nextVenueName || "Find a venue and start planning your event."}</Text>{k.countdown.nextEventDate ? <Text>{new Date(k.countdown.nextEventDate).toLocaleDateString()} · {k.countdown.plannedGuests} guests · hall capacity {k.countdown.bookedHallCapacity}</Text> : null}</Card>
      {k.planning.expiringHoldsCount > 0 ? <Notice tone="warning">{`${k.planning.expiringHoldsCount} booking hold(s) expire within 24 hours. Check your booking and deposit status.`}</Notice> : null}
      <Card><Text variant="heading">Your booking budget</Text><Text>Total committed: {etb(k.budget.totalCommittedSpendEtb)}</Text><Text>Verified payments: {etb(k.budget.totalDepositsPaidEtb)}</Text><Text>Remaining balance: {etb(k.budget.remainingBalanceDueEtb)}</Text><Text>Awaiting verification: {etb(k.budget.pendingVerificationEtb)} ({k.budget.pendingVerificationCount})</Text></Card>
      <Card><Text variant="heading">Planning progress</Text><Text>{k.planning.confirmedBookingsCount} confirmed · {k.planning.requestedBookingsCount} requested</Text><Text>{k.planning.totalInquiriesCount} inquiries · {k.planning.unreadRepliesCount} replies to review</Text></Card>
      <Button title="My bookings" icon="calendar-outline" onPress={() => router.push("/(customer)/bookings")} />
      <Button title="Payment history" variant="secondary" onPress={() => router.push("/payments")} />
      <Button title="Vendor inquiries" variant="secondary" onPress={() => router.push("/vendor-inquiries")} />
      <Button title="Saved venues and vendors" variant="secondary" onPress={() => router.push("/saved")} />
    </>}
  </CustomerPage>;
}
