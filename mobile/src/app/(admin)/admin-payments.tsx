import { Attachment } from "@/features/Attachment";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminApi, type AdminPayment } from "@/api/admin";
import {
  AdminPage,
  adminKeys,
  adminStyles,
  Choices,
  Detail,
  etb,
  human,
  useAdminAction,
  when,
} from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Card, Notice } from "@/ui/Layout";
import { Text } from "@/ui/Text";

function PaymentCard({ payment, canReview }: { payment: AdminPayment; canReview: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const action = useAdminAction();
  return (
    <Card style={adminStyles.card}>
      <Text variant="heading">
        {etb(payment.amountEtb)} · {human(payment.status)}
      </Text>
      <Text>{payment.venueName ?? human(payment.purpose)}</Text>
      <Text variant="caption">
        {payment.payerName ?? "Payer"} · {human(payment.provider)} · {when(payment.createdAt)}
      </Text>
      <Button
        title={open ? "Close payment" : "Review payment details"}
        compact
        variant="secondary"
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <>
          <Attachment url={payment.receiptImageUrl} />
          {payment.customerDisputedAt ? (
            <Notice tone="warning">Disputed {when(payment.customerDisputedAt)}</Notice>
          ) : null}
          <Detail label="Purpose" value={human(payment.purpose)} />
          <Detail
            label="Collection"
            value={`${human(payment.collector)} · ${human(payment.settlementMode)}`}
          />
          <Detail label="Payment reference" value={payment.referenceCode} />
          <Detail label="Receipt note" value={payment.receiptNote} />
          <Detail label="Payer phone" value={payment.payerPhone} />
          <Detail label="Platform fee" value={etb(payment.platformFeeEtb)} />
          {action.feedback}
          {payment.status === "pending_verification" ? (
            payment.collector === "gateway" ? (
              <Notice>Gateway payments are settled by the signed gateway confirmation.</Notice>
            ) : canReview ? (
              <>
                <Notice>
                  Check the actual bank or Telebirr receipt before approving. Approval can confirm a booking
                  or activate a paid service.
                </Notice>
                <Field
                  label="Verification or rejection reason"
                  value={reason}
                  onChangeText={setReason}
                  multiline
                />
                <Button
                  title="Approve verified payment"
                  disabled={action.busy || (payment.collector !== "platform" && !reason.trim())}
                  onPress={() =>
                    action.confirm(
                      "Approve this payment?",
                      `Confirm you received ${etb(payment.amountEtb)} with reference ${payment.referenceCode ?? "not supplied"}.`,
                      () =>
                        adminApi.verifyPayment(payment.id, "approve", undefined, reason.trim() || undefined),
                      "Payment approved.",
                    )
                  }
                />

                <Button
                  title="Reject payment"
                  variant="danger"
                  disabled={action.busy || !reason.trim()}
                  onPress={() =>
                    action.confirm(
                      "Reject this payment?",
                      reason.trim(),
                      () => adminApi.verifyPayment(payment.id, "reject", reason.trim()),
                      "Payment rejected.",
                    )
                  }
                />
              </>
            ) : (
              <Notice>
                This direct payment must be reviewed by the venue's manager or an authorized concierge
                operator.
              </Notice>
            )
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
export default function AdminPayments() {
  const [filter, setFilter] = useState("pending_verification");
  const [search, setSearch] = useState("");
  const list = useQuery({ queryKey: adminKeys("payments"), queryFn: adminApi.payments });
  const visible = (list.data ?? []).filter(
    (p) =>
      (filter === "all" || p.status === filter) &&
      `${p.venueName ?? ""} ${p.payerName ?? ""} ${p.referenceCode ?? ""}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const canReview = (p: AdminPayment) => ["platform", "vendor", "venue"].includes(p.collector);
  return (
    <AdminPage title="Payment review" query={list}>
      <Choices
        label="Status"
        value={filter}
        values={["pending_verification", "succeeded", "rejected", "all"]}
        onChange={setFilter}
      />
      <Field
        label="Search loaded payments"
        value={search}
        onChangeText={setSearch}
        placeholder="Venue, payer or reference"
      />
      {visible.length ? (
        visible.map((p) => <PaymentCard key={`${p.id}:${p.status}`} payment={p} canReview={canReview(p)} />)
      ) : (
        <Notice>No matching payments.</Notice>
      )}
    </AdminPage>
  );
}
