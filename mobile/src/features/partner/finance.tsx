import { View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { partnerApi, useManagedVenues, type FeeStatement } from "@/api/partner";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/ui/Button";
import { Notice } from "@/ui/Layout";
import { ActionRow, KeyValue, ListRow, RowGroup, SectionTitle, StatusBadge, etb, label, work } from "@/ui/Work";

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const owed = (s: FeeStatement) => Math.max(0, s.totalAmountEtb - s.paidAmountEtb);

/** Billing data for one venue or vendor (subscription, promotion, statements, payments, payouts). */
export function usePartnerFinance(partnerType: "venue" | "vendor", partnerId: string | undefined) {
  const { account } = useAuth();
  const managed = useManagedVenues();
  const valid = Boolean(account && partnerId);
  const subscriptions = useQuery({ queryKey: ["partnerSubscriptions", account?.id], queryFn: partnerApi.subscriptions, enabled: valid });
  const statements = useQuery({ queryKey: ["partnerStatements", account?.id], queryFn: partnerApi.statements, enabled: valid });
  const payments = useQuery({
    queryKey: ["partnerPayments", account?.id, partnerType, partnerId],
    queryFn: () => partnerApi.payments(partnerType === "venue" ? partnerId : undefined),
    enabled: valid,
  });
  const canViewPayouts = partnerType === "venue" && managed.data?.venue?.id === partnerId && managed.canManage;
  const payouts = useQuery({ queryKey: ["partnerPayouts", account?.id, partnerId], queryFn: () => partnerApi.payouts(partnerId!), enabled: valid && canViewPayouts });
  const refetch = async () => {
    await Promise.all([subscriptions.refetch(), statements.refetch(), payments.refetch(), ...(canViewPayouts ? [payouts.refetch()] : [])]);
  };
  return { valid, subscriptions, statements, payments, payouts, canViewPayouts, refetch };
}

export function FinanceView({ partnerType, partnerId }: { partnerType: "venue" | "vendor"; partnerId: string }) {
  const router = useRouter();
  const f = usePartnerFinance(partnerType, partnerId);
  const pay = (purpose: string, targetReferenceId?: string) =>
    router.push({ pathname: "/payment", params: { purpose, partnerType, partnerId, ...(targetReferenceId ? { targetReferenceId } : {}) } });

  const sub = f.subscriptions.data?.subscriptions.find((s) => s.partnerId === partnerId && s.partnerType === partnerType);
  const settings = f.subscriptions.data?.settings;
  const statements = f.statements.data?.filter((s) => s.partnerId === partnerId && s.partnerType === partnerType) ?? [];
  const unpaid = statements.filter((s) => (s.status === "open" || s.status === "overdue") && s.totalAmountEtb > s.paidAmountEtb);
  const transactions = f.payments.data?.filter((p) => p.partnerId === partnerId || (partnerType === "venue" && p.venueId === partnerId)) ?? [];
  const subNeedsPayment = !sub || sub.status === "onboarding_grace" || sub.status === "past_due" || sub.status === "suspended";

  return (
    <>
      {unpaid.length || subNeedsPayment ? (
        <RowGroup title="To pay">
          {subNeedsPayment ? (
            <ActionRow
              count="!"
              tone={sub?.status === "past_due" || sub?.status === "suspended" ? "danger" : "warning"}
              title="Annual subscription"
              detail={sub ? `${label(sub.status)} · ${etb(sub.annualFeeEtb)} per year` : "Keeps your listing visible"}
              onPress={() => pay("annual_subscription")}
            />
          ) : null}
          {unpaid.map((s) => (
            <ActionRow
              key={s.id}
              count="!"
              tone={s.status === "overdue" ? "danger" : "warning"}
              title={`Fee statement · ${etb(owed(s))}`}
              detail={`${day(s.periodStart)} – ${day(s.periodEnd)}${s.status === "overdue" ? " · overdue" : ""}`}
              onPress={() => pay("fee_statement", s.id)}
            />
          ))}
        </RowGroup>
      ) : null}

      <RowGroup title="Subscription">
        {f.subscriptions.isPending ? (
          <ListRow title="Loading…" />
        ) : sub ? (
          <>
            <KeyValue label="Status" value={<StatusBadge status={sub.status} />} />
            <KeyValue label="Annual fee" value={etb(sub.annualFeeEtb)} />
            <KeyValue label="Current period ends" value={day(sub.currentPeriodEnd)} />
          </>
        ) : (
          <ListRow title="No subscription yet" subtitle="Pay the annual fee to keep your listing visible." />
        )}
      </RowGroup>
      {sub && !subNeedsPayment ? <Button title="Pay next year early" variant="secondary" onPress={() => pay("annual_subscription")} /> : null}

      <View style={work.stack}>
        <SectionTitle>Promote your listing</SectionTitle>
        <RowGroup>
          <ListRow
            icon="star-outline"
            title={settings ? `${etb(settings.premiumBoostPriceEtb)} for ${settings.premiumBoostDurationDays} days` : "Show up first in search"}
            subtitle="Promotion starts once your payment is verified."
            onPress={settings ? () => pay("premium_boost") : undefined}
          />
        </RowGroup>
      </View>

      {statements.length ? (
        <RowGroup title="Fee statements">
          {statements.map((s) => (
            <ListRow
              key={s.id}
              title={`${day(s.periodStart)} – ${day(s.periodEnd)}`}
              subtitle={`Total ${etb(s.totalAmountEtb)} · Paid ${etb(s.paidAmountEtb)}${s.notes ? ` · ${s.notes}` : ""}`}
              value={etb(owed(s))}
              badge={<StatusBadge status={s.status} />}
            />
          ))}
        </RowGroup>
      ) : null}

      <RowGroup title="Payment history">
        {f.payments.isPending ? (
          <ListRow title="Loading…" />
        ) : transactions.length ? (
          transactions.map((p) => (
            <ListRow
              key={p.id}
              title={label(p.purpose)}
              subtitle={`${label(p.provider)} · Ref ${p.referenceCode}${p.rejectionReason ? `\nRejected: ${p.rejectionReason}` : ""}`}
              value={etb(p.amountEtb)}
              badge={<StatusBadge status={p.status} />}
              meta={day(p.createdAt)}
            />
          ))
        ) : (
          <ListRow title="No payments yet" />
        )}
      </RowGroup>

      {f.canViewPayouts ? (
        <View style={work.stack}>
          <RowGroup title="Payouts to you">
            {f.payouts.isPending ? (
              <ListRow title="Loading…" />
            ) : f.payouts.data?.payouts.length ? (
              f.payouts.data.payouts.map((p) => (
                <ListRow
                  key={p.id}
                  title={etb(p.netPayoutEtb)}
                  subtitle={`Collected ${etb(p.grossCollectedEtb)} · Commission ${etb(p.commissionWithheldEtb)}`}
                  badge={<StatusBadge status={p.status} />}
                  meta={p.transferReference ? `Transfer ${p.transferReference}` : day(p.createdAt)}
                />
              ))
            ) : (
              <ListRow title="No payouts yet" />
            )}
          </RowGroup>
          {f.payouts.data?.commissionLedger.length ? (
            <RowGroup title="Commission">
              {f.payouts.data.commissionLedger.map((l) => (
                <ListRow key={l.id} title={etb(l.commissionEtb)} subtitle={label(l.collectionMethod)} badge={<StatusBadge status={l.status} />} />
              ))}
            </RowGroup>
          ) : null}
          <Button title="Manage payout accounts" variant="secondary" onPress={() => router.push({ pathname: "/venue-business", params: { section: "payouts" } })} />
        </View>
      ) : null}

      {f.subscriptions.isError || f.statements.isError || f.payments.isError ? (
        <Notice tone="danger">Some billing information couldn't load. Pull down to try again.</Notice>
      ) : null}
    </>
  );
}
