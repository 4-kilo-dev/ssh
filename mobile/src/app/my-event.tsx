import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { customerApi } from "@/api/customer";
import { useAuth } from "@/auth/AuthProvider";
import { CustomerPage } from "@/features/CustomerPage";
import { useT } from "@/i18n";
import { Notice } from "@/ui/Layout";
import { ErrorView, LoadingView } from "@/ui/States";
import { Hero, KeyValue, ListRow, RowGroup, etb } from "@/ui/Work";

/** The customer's event at a glance: countdown, budget, progress and shortcuts. */
export default function MyEventScreen() {
  const t = useT();
  const { account } = useAuth();
  const router = useRouter();
  const q = useQuery({ queryKey: ["myEvent", account?.id], queryFn: customerApi.kpis, enabled: Boolean(account) });
  const k = q.data;
  const days = k?.countdown.nextEventDays;

  return (
    <CustomerPage title={t("myEventTitle")} refresh={q.refetch}>
      {q.isPending ? (
        <LoadingView />
      ) : q.isError || !k ? (
        <ErrorView error={q.error} onRetry={q.refetch} />
      ) : (
        <>
          <Hero
            title={days == null ? t("planNextEvent") : days <= 0 ? t("eventToday") : t("daysToGo", { n: days })}
            subtitle={
              k.countdown.nextEventDate
                ? `${k.countdown.nextVenueName ?? ""} · ${t("eventSummary", {
                    date: new Date(k.countdown.nextEventDate).toLocaleDateString(),
                    guests: k.countdown.plannedGuests,
                  })}`
                : t("findVenueToStart")
            }
          />
          {k.planning.expiringHoldsCount > 0 ? <Notice tone="warning">{t("holdsExpiring", { n: k.planning.expiringHoldsCount })}</Notice> : null}

          <RowGroup title={t("budgetTitle")}>
            <KeyValue label={t("budgetCommitted")} value={etb(k.budget.totalCommittedSpendEtb)} />
            <KeyValue label={t("budgetPaid")} value={etb(k.budget.totalDepositsPaidEtb)} />
            <KeyValue label={t("budgetRemaining")} value={etb(k.budget.remainingBalanceDueEtb)} />
            {k.budget.pendingVerificationCount > 0 ? (
              <KeyValue label={t("budgetPending")} value={`${etb(k.budget.pendingVerificationEtb)} (${k.budget.pendingVerificationCount})`} />
            ) : null}
          </RowGroup>

          <RowGroup title={t("progressTitle")}>
            <KeyValue
              label={t("progressBookings")}
              value={t("progressBookingsValue", { confirmed: k.planning.confirmedBookingsCount, requested: k.planning.requestedBookingsCount })}
            />
            <KeyValue
              label={t("progressInquiries")}
              value={t("progressInquiriesValue", { total: k.planning.totalInquiriesCount, unread: k.planning.unreadRepliesCount })}
            />
          </RowGroup>

          <RowGroup title={t("shortcutsTitle")}>
            <ListRow icon="calendar-outline" title={t("bookingsTitle")} onPress={() => router.push("/(customer)/bookings")} />
            <ListRow icon="card-outline" title={t("paymentHistory")} onPress={() => router.push("/payments")} />
            <ListRow icon="chatbubbles-outline" title={t("vendorInquiriesTitle")} onPress={() => router.push("/vendor-inquiries")} />
            <ListRow icon="heart-outline" title={t("savedPlaces")} onPress={() => router.push("/saved")} />
          </RowGroup>
        </>
      )}
    </CustomerPage>
  );
}
