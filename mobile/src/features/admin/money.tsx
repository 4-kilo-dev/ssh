import { useState } from "react";
import { View } from "react-native";
import { adminApi, type AdminPayment, type AdminSubscription } from "@/api/admin";
import { Attachment } from "@/features/Attachment";
import { AdminPage, Choices, human, useAdminAction, useSuperAdmin, when } from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Notice, layout } from "@/ui/Layout";
import { DetailHeader, FilterTabs, KeyValue, ListRow, Paragraph, RowGroup, SearchBar, StatusBadge, etb, work } from "@/ui/Work";
import { formatPhone } from "@/utils/phone";
import { match, useOpenDetail, usePayments, useSubscriptions } from "./data";

const countBy = <T,>(list: T[] | undefined, test: (item: T) => boolean) => (list ?? []).filter(test).length;

export function NothingHere({ text }: { text: string }) {
  return (
    <RowGroup>
      <ListRow icon="checkmark-done-outline" title={text} />
    </RowGroup>
  );
}

/* ---------------- Payments ---------------- */

type PaymentFilter = "pending_verification" | "succeeded" | "rejected" | "all";

/** Who may verify a payment from the admin app (server rules decide in the end). */
const canReview = (p: AdminPayment) => ["platform", "vendor", "venue"].includes(p.collector);

export function PaymentsList() {
  const list = usePayments();
  const open = useOpenDetail();
  const [filter, setFilter] = useState<PaymentFilter>("pending_verification");
  const [search, setSearch] = useState("");
  const data = list.data ?? [];
  const visible = data.filter(
    (p) => (filter === "all" || p.status === filter) && match(search, p.venueName, p.payerName, p.referenceCode)
  );
  return (
    <View style={work.stack}>
      <FilterTabs<PaymentFilter>
        value={filter}
        onChange={setFilter}
        options={[
          { key: "pending_verification", label: "To verify", count: countBy(data, (p) => p.status === "pending_verification") },
          { key: "succeeded", label: "Approved" },
          { key: "rejected", label: "Rejected" },
          { key: "all", label: "All", count: data.length },
        ]}
      />
      <SearchBar value={search} onChange={setSearch} placeholder="Venue, payer or reference" />
      {list.isPending ? null : visible.length ? (
        <RowGroup>
          {visible.map((p) => (
            <ListRow
              key={p.id}
              title={p.venueName ?? human(p.purpose)}
              subtitle={`${p.payerName ?? "Payer"} · ${human(p.purpose)}`}
              value={etb(p.amountEtb)}
              badge={p.customerDisputedAt ? <StatusBadge status="failed" text="Disputed" /> : <StatusBadge status={p.status} />}
              meta={when(p.createdAt)}
              onPress={() => open("payment", p.id)}
            />
          ))}
        </RowGroup>
      ) : (
        <NothingHere text={filter === "pending_verification" ? "No payments waiting for review" : "No matching payments"} />
      )}
    </View>
  );
}

export function PaymentDetail({ id }: { id: string }) {
  const list = usePayments();
  const action = useAdminAction();
  const [reason, setReason] = useState("");
  const p = list.data?.find((x) => x.id === id);
  const reviewable = p?.status === "pending_verification" && p.collector !== "gateway" && canReview(p);
  // A payment the venue or vendor collected directly needs a written reason to approve.
  const needsOverride = Boolean(p && p.collector !== "platform");

  return (
    <AdminPage
      title="Payment"
      query={list}
      footer={
        reviewable && p ? (
          <Button
            title="Approve payment"
            icon="checkmark"
            loading={action.busy}
            disabled={action.busy || (needsOverride && !reason.trim())}
            style={layout.flex}
            onPress={() =>
              action.confirm(
                "Approve this payment?",
                `Confirm you received ${etb(p.amountEtb)} with reference ${p.referenceCode ?? "not supplied"}.`,
                () => adminApi.verifyPayment(p.id, "approve", undefined, reason.trim() || undefined),
                "Payment approved."
              )
            }
          />
        ) : undefined
      }
    >
      {!p ? (
        <Notice tone="warning">This payment is no longer in the list.</Notice>
      ) : (
        <>
          <DetailHeader title={etb(p.amountEtb)} subtitle={p.venueName ?? human(p.purpose)} badges={<StatusBadge status={p.status} />} />
          {action.feedback}
          {p.customerDisputedAt ? <Notice tone="warning">{`The customer disputed this payment on ${when(p.customerDisputedAt)}.`}</Notice> : null}
          <Attachment url={p.receiptImageUrl} />
          <RowGroup title="Details">
            <KeyValue label="Purpose" value={human(p.purpose)} />
            <KeyValue label="Payer" value={p.payerName ?? "—"} />
            <KeyValue label="Payer phone" value={p.payerPhone ? formatPhone(p.payerPhone) : "—"} />
            <KeyValue label="Method" value={human(p.provider)} />
            <KeyValue label="Collected by" value={`${human(p.collector)} · ${human(p.settlementMode)}`} />
            <KeyValue label="Reference" value={p.referenceCode ?? "—"} mono />
            <KeyValue label="Platform fee" value={etb(p.platformFeeEtb)} />
            <KeyValue label="Received" value={when(p.createdAt)} />
            {p.verificationDueAt ? <KeyValue label="Verify by" value={when(p.verificationDueAt)} /> : null}
          </RowGroup>
          {p.receiptNote ? (
            <RowGroup title="Receipt note">
              <Paragraph>{p.receiptNote}</Paragraph>
            </RowGroup>
          ) : null}
          {p.status !== "pending_verification" ? null : p.collector === "gateway" ? (
            <Notice>Gateway payments are settled by the signed gateway confirmation.</Notice>
          ) : reviewable ? (
            <View style={work.stack}>
              <Notice tone="warning">Check the bank or Telebirr receipt first. Approving can confirm a booking or turn on a paid service.</Notice>
              <Field
                label={needsOverride ? "Reason (needed to approve or reject)" : "Reason (needed to reject)"}
                value={reason}
                onChangeText={setReason}
                multiline
                hint={needsOverride ? "The venue or vendor collected this payment directly." : "Sent to the payer if you reject."}
              />
              <Button
                title="Reject payment"
                variant="danger"
                disabled={action.busy || !reason.trim()}
                onPress={() =>
                  action.confirm("Reject this payment?", reason.trim(), () => adminApi.verifyPayment(p.id, "reject", reason.trim()), "Payment rejected.")
                }
              />
            </View>
          ) : (
            <Notice>This direct payment is reviewed by the venue's manager or a concierge operator.</Notice>
          )}
        </>
      )}
    </AdminPage>
  );
}

/* ---------------- Subscriptions ---------------- */

export function SubscriptionsList() {
  const subscriptions = useSubscriptions();
  const open = useOpenDetail();
  const [search, setSearch] = useState("");
  const subs = (subscriptions.data ?? []).filter((s) => match(search, s.partnerName));
  return (
    <View style={work.stack}>
      <SearchBar value={search} onChange={setSearch} placeholder="Partner name" />
      {subs.length ? (
        <RowGroup>
          {subs.map((s) => (
            <ListRow
              key={s.id}
              title={s.partnerName}
              subtitle={`${human(s.partnerType)} · renews ${s.currentPeriodEnd ? new Date(s.currentPeriodEnd).toLocaleDateString() : "—"}`}
              value={etb(s.annualFeeEtb)}
              badge={<StatusBadge status={s.status} />}
              onPress={() => open("subscription", s.id)}
            />
          ))}
        </RowGroup>
      ) : (
        <NothingHere text={subscriptions.isPending ? "Loading…" : "No matching subscriptions"} />
      )}
    </View>
  );
}

export function SubscriptionDetail({ id }: { id: string }) {
  const superAdmin = useSuperAdmin();
  const list = useSubscriptions();
  const action = useAdminAction();
  const item = list.data?.find((x) => x.id === id);
  const [status, setStatus] = useState<AdminSubscription["status"] | undefined>(item?.status);
  const allowed: AdminSubscription["status"][] = superAdmin ? ["onboarding_grace", "active", "past_due", "suspended"] : ["onboarding_grace", "past_due"];
  const current = status ?? item?.status;

  return (
    <AdminPage
      title="Subscription"
      query={list}
      footer={
        item && current ? (
          <Button
            title="Update status"
            style={layout.flex}
            loading={action.busy}
            disabled={current === item.status || !allowed.includes(current)}
            onPress={() =>
              action.confirm(
                "Update subscription?",
                `${item.partnerName}: ${human(current)}. This can change listing visibility and renew the period.`,
                () => adminApi.setSubscription({ partnerType: item.partnerType, partnerId: item.partnerId, status: current })
              )
            }
          />
        ) : undefined
      }
    >
      {!item || !current ? (
        <Notice tone="warning">This subscription is no longer in the list.</Notice>
      ) : (
        <>
          <DetailHeader title={item.partnerName} subtitle={`${human(item.partnerType)} subscription`} badges={<StatusBadge status={item.status} />} />
          {action.feedback}
          <RowGroup title="Plan">
            <KeyValue label="Annual fee" value={etb(item.annualFeeEtb)} />
            <KeyValue label="Current period ends" value={item.currentPeriodEnd ? new Date(item.currentPeriodEnd).toLocaleDateString() : "—"} />
          </RowGroup>
          <Choices label="Change status to" value={current} values={allowed} onChange={setStatus} />
          {!superAdmin ? <Notice>Activating or suspending a subscription needs Super Admin.</Notice> : null}
        </>
      )}
    </AdminPage>
  );
}
