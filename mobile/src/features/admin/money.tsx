import { useState } from "react";
import { View } from "react-native";
import { adminApi, type AdminPayment, type AdminPayout, type AdminStatement, type AdminSubscription } from "@/api/admin";
import { AdminPage, Choices, ReasonAction, human, useAdminAction, useSuperAdmin, when } from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Notice, layout } from "@/ui/Layout";
import { Badge, DetailHeader, FilterTabs, KeyValue, ListRow, Paragraph, RowGroup, SearchBar, StatusBadge, etb, work } from "@/ui/Work";
import { formatPhone } from "@/utils/phone";
import { match, useAdminVenues, useOpenDetail, usePayments, usePayouts, useStatements, useSubscriptions } from "./data";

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
              badge={<StatusBadge status={p.status} />}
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
  const superAdmin = useSuperAdmin();
  const list = usePayments();
  const venues = useAdminVenues(!superAdmin);
  const action = useAdminAction();
  const p = list.data?.find((x) => x.id === id);
  const canReview = (x: AdminPayment) =>
    superAdmin || x.collector === "platform" || Boolean(venues.data?.some((v) => v.id === x.venueId && v.managementMode !== "self_managed"));
  const reviewable = p?.status === "pending_verification" && p.collector !== "gateway" && canReview(p);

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
            style={layout.flex}
            onPress={() =>
              action.confirm(
                "Approve this payment?",
                `Confirm you received ${etb(p.amountEtb)} with reference ${p.referenceCode ?? "not supplied"}.`,
                () => adminApi.verifyPayment(p.id, "approve"),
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
          <RowGroup title="Details">
            <KeyValue label="Purpose" value={human(p.purpose)} />
            <KeyValue label="Payer" value={p.payerName ?? "—"} />
            <KeyValue label="Payer phone" value={p.payerPhone ? formatPhone(p.payerPhone) : "—"} />
            <KeyValue label="Method" value={human(p.provider)} />
            <KeyValue label="Collection" value={human(p.settlementMode)} />
            <KeyValue label="Reference" value={p.referenceCode ?? "—"} mono />
            <KeyValue label="Platform fee" value={etb(p.platformFeeEtb)} />
            <KeyValue label="Received" value={when(p.createdAt)} />
          </RowGroup>
          {p.receiptNote ? (
            <RowGroup title="Receipt note">
              <Paragraph>{p.receiptNote}</Paragraph>
            </RowGroup>
          ) : null}
          {p.status !== "pending_verification" ? null : p.collector === "gateway" ? (
            <Notice>Gateway payments are settled by the signed gateway confirmation.</Notice>
          ) : reviewable ? (
            <>
              <Notice tone="warning">Check the bank or Telebirr receipt first. Approving can confirm a booking or turn on a paid service.</Notice>
              <ReasonAction
                title="Reject payment"
                fieldLabel="Reason (sent to the payer)"
                danger
                busy={action.busy}
                onSubmit={(reason) =>
                  action.confirm("Reject this payment?", reason, () => adminApi.verifyPayment(p.id, "reject", reason), "Payment rejected.")
                }
              />
            </>
          ) : (
            <Notice>This direct payment is reviewed by the venue's manager or a concierge operator.</Notice>
          )}
        </>
      )}
    </AdminPage>
  );
}

/* ---------------- Payouts ---------------- */

type PayoutFilter = "pending_payout" | "processing" | "paid" | "all";

export function PayoutsList() {
  const list = usePayouts();
  const open = useOpenDetail();
  const [filter, setFilter] = useState<PayoutFilter>("pending_payout");
  const data = list.data ?? [];
  const visible = data.filter((p) => filter === "all" || p.status === filter);
  return (
    <View style={work.stack}>
      <FilterTabs<PayoutFilter>
        value={filter}
        onChange={setFilter}
        options={[
          { key: "pending_payout", label: "Due", count: countBy(data, (p) => p.status === "pending_payout") },
          { key: "processing", label: "Processing", count: countBy(data, (p) => p.status === "processing") },
          { key: "paid", label: "Paid" },
          { key: "all", label: "All", count: data.length },
        ]}
      />
      {list.isPending ? null : visible.length ? (
        <RowGroup>
          {visible.map((p) => (
            <ListRow
              key={p.id}
              title={p.venueName}
              subtitle={`Collected ${etb(p.grossCollectedEtb)} · Commission ${etb(p.commissionWithheldEtb)}`}
              value={etb(p.netPayoutEtb)}
              badge={<StatusBadge status={p.status} />}
              onPress={() => open("payout", p.id)}
            />
          ))}
        </RowGroup>
      ) : (
        <NothingHere text={filter === "pending_payout" ? "No payouts due" : "No payouts with this status"} />
      )}
    </View>
  );
}

const PROVIDERS = ["cbe", "telebirr", "bank_transfer"] as const;
const providerName = (p: string) => (p === "cbe" ? "CBE" : human(p));

export function PayoutDetail({ id }: { id: string }) {
  const superAdmin = useSuperAdmin();
  const list = usePayouts();
  const action = useAdminAction();
  const p = list.data?.find((x) => x.id === id);
  const [reference, setReference] = useState(p?.transferReference ?? "");
  const [provider, setProvider] = useState<string>("cbe");
  const [notes, setNotes] = useState("");
  const terminal = p ? ["paid", "settled_at_gateway", "cancelled"].includes(p.status) : true;

  const save = (x: AdminPayout, status: "processing" | "paid" | "cancelled") =>
    action.confirm(
      status === "paid" ? "Record completed transfer?" : status === "cancelled" ? "Cancel this payout?" : "Mark as processing?",
      status === "paid"
        ? `Confirm ${etb(x.netPayoutEtb)} was already sent to ${x.venueName}. This records the transfer; it does not send money.`
        : `${x.venueName} · ${etb(x.netPayoutEtb)}`,
      () => adminApi.disburse(x.id, { status, transferReference: reference.trim() || undefined, transferProvider: provider, notes: notes.trim() || undefined })
    );

  return (
    <AdminPage
      title="Payout"
      query={list}
      footer={
        p && !terminal && superAdmin ? (
          <Button title="Record transfer" icon="checkmark" style={layout.flex} disabled={action.busy || !reference.trim()} onPress={() => save(p, "paid")} />
        ) : undefined
      }
    >
      {!p ? (
        <Notice tone="warning">This payout is no longer in the list.</Notice>
      ) : (
        <>
          <DetailHeader title={etb(p.netPayoutEtb)} subtitle={`to ${p.venueName}`} badges={<StatusBadge status={p.status} />} />
          {action.feedback}
          <RowGroup title="Breakdown">
            <KeyValue label="Collected" value={etb(p.grossCollectedEtb)} />
            <KeyValue label="Commission kept" value={`− ${etb(p.commissionWithheldEtb)}`} />
            <KeyValue label="Net payout" value={etb(p.netPayoutEtb)} />
          </RowGroup>
          {p.destinationAccount ? (
            <RowGroup title="Send to">
              <KeyValue label="Account" value={`${providerName(p.destinationAccount.provider)} · ${p.destinationAccount.accountNumber}`} mono />
              <KeyValue label="Account holder" value={p.destinationAccount.accountHolderName} />
            </RowGroup>
          ) : (
            <Notice tone="warning">No destination account is attached. Confirm where to send the money before recording a transfer.</Notice>
          )}
          {terminal ? (
            <RowGroup title="Transfer">
              <KeyValue label="Reference" value={p.transferReference ?? "—"} mono />
            </RowGroup>
          ) : (
            <View style={work.stack}>
              <Choices label="Sent with" value={provider} values={PROVIDERS} onChange={setProvider} format={providerName} />
              <Field label="Transfer reference" value={reference} onChangeText={setReference} autoCapitalize="none" hint={superAdmin ? "Needed to record the transfer" : undefined} />
              <Field label="Notes (optional)" value={notes} onChangeText={setNotes} multiline />
              <Button title="Mark as processing" variant="secondary" disabled={action.busy || p.status === "processing"} onPress={() => save(p, "processing")} />
              {superAdmin ? (
                <Button title="Cancel payout" variant="danger" disabled={action.busy} onPress={() => save(p, "cancelled")} />
              ) : (
                <Notice>Only a Super Admin can record a transfer or cancel a payout.</Notice>
              )}
            </View>
          )}
        </>
      )}
    </AdminPage>
  );
}

/* ---------------- Subscriptions & fee statements ---------------- */

type FeesView = "subscriptions" | "statements";
const outstanding = (s: AdminStatement) => Math.max(0, s.totalAmountEtb - s.paidAmountEtb);

export function FeesList() {
  const subscriptions = useSubscriptions();
  const statements = useStatements();
  const open = useOpenDetail();
  const [view, setView] = useState<FeesView>("subscriptions");
  const [search, setSearch] = useState("");
  const subs = (subscriptions.data ?? []).filter((s) => match(search, s.partnerName));
  const stmts = (statements.data ?? []).filter((s) => match(search, s.partnerName));
  return (
    <View style={work.stack}>
      <FilterTabs<FeesView>
        value={view}
        onChange={setView}
        options={[
          { key: "subscriptions", label: "Subscriptions", count: subscriptions.data?.length },
          { key: "statements", label: "Fee statements", count: statements.data?.length },
        ]}
      />
      <SearchBar value={search} onChange={setSearch} placeholder="Partner name" />
      {view === "subscriptions" ? (
        subs.length ? (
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
        )
      ) : (
        <>
          <GenerateStatement />
          {stmts.length ? (
            <RowGroup title="Statements">
              {stmts.map((s) => (
                <ListRow
                  key={s.id}
                  title={s.partnerName}
                  subtitle={`Total ${etb(s.totalAmountEtb)} · Paid ${etb(s.paidAmountEtb)}`}
                  value={etb(outstanding(s))}
                  badge={<StatusBadge status={s.status} />}
                  onPress={() => open("statement", s.id)}
                />
              ))}
            </RowGroup>
          ) : (
            <NothingHere text={statements.isPending ? "Loading…" : "No matching fee statements"} />
          )}
        </>
      )}
    </View>
  );
}

/** Pick a venue, then turn its unbilled commission into a fee statement. */
function GenerateStatement() {
  const venues = useAdminVenues();
  const action = useAdminAction();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [venueId, setVenueId] = useState("");
  const selected = venues.data?.find((v) => v.id === venueId);
  if (!open) {
    return (
      <RowGroup>
        <ListRow icon="document-text-outline" title="Generate a statement" subtitle="Bill a venue's unbilled commission" onPress={() => setOpen(true)} />
      </RowGroup>
    );
  }
  const options = (venues.data ?? []).filter((v) => match(search, v.name, v.area)).slice(0, 8);
  return (
    <View style={work.stack}>
      {action.feedback}
      <SearchBar value={search} onChange={setSearch} placeholder="Find a venue" />
      <RowGroup title="Choose a venue">
        {options.map((v) => (
          <ListRow
            key={v.id}
            title={v.name}
            subtitle={v.area}
            badge={venueId === v.id ? <Badge text="Selected" tone="success" icon="checkmark" /> : undefined}
            onPress={() => setVenueId(v.id)}
          />
        ))}
      </RowGroup>
      <View style={layout.row}>
        <Button title="Close" variant="ghost" compact style={layout.flex} onPress={() => setOpen(false)} />
        <Button
          title="Generate"
          compact
          style={layout.flex}
          disabled={!selected || action.busy}
          onPress={() => selected && action.confirm("Generate fee statement?", selected.name, () => adminApi.generateStatement(selected.id), "Fee statement generated.")}
        />
      </View>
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

export function StatementDetail({ id }: { id: string }) {
  const superAdmin = useSuperAdmin();
  const list = useStatements();
  const action = useAdminAction();
  const item = list.data?.find((x) => x.id === id);
  const targets = (["open", "overdue", ...(superAdmin ? ["paid", "waived"] : [])] as AdminStatement["status"][]).filter((s) => s !== item?.status);

  return (
    <AdminPage title="Fee statement" query={list}>
      {!item ? (
        <Notice tone="warning">This statement is no longer in the list.</Notice>
      ) : (
        <>
          <DetailHeader title={etb(outstanding(item))} subtitle={`outstanding · ${item.partnerName}`} badges={<StatusBadge status={item.status} />} />
          {action.feedback}
          <RowGroup title="Amounts">
            <KeyValue label="Statement total" value={etb(item.totalAmountEtb)} />
            <KeyValue label="Paid" value={etb(item.paidAmountEtb)} />
            <KeyValue label="Outstanding" value={etb(outstanding(item))} />
          </RowGroup>
          {item.notes ? (
            <RowGroup title="Notes">
              <Paragraph>{item.notes}</Paragraph>
            </RowGroup>
          ) : null}
          <View style={work.stack}>
            {targets.map((s) => (
              <Button
                key={s}
                title={`Mark as ${human(s).toLowerCase()}`}
                variant={s === "waived" ? "danger" : "secondary"}
                disabled={action.busy}
                onPress={() => action.confirm("Update fee statement?", `${item.partnerName} · ${etb(item.totalAmountEtb)} → ${human(s)}.`, () => adminApi.setStatement(item.id, s))}
              />
            ))}
          </View>
        </>
      )}
    </AdminPage>
  );
}
