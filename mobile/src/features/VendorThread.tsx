import { useT } from "@/i18n";
import { useChatSocket } from "./useChatSocket";
import { Attachment } from "@/features/Attachment";
import { useState } from "react";
import { View, Alert } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { Field } from "@/ui/Field";
import { Chip } from "@/ui/Chip";
import { Button } from "@/ui/Button";
import { Card, Notice, layout } from "@/ui/Layout";
import { Text } from "@/ui/Text";
import { ErrorView, LoadingView } from "@/ui/States";
import { paymentApi } from "@/api/endpoints";
import { pickReceipt } from "@/api/receipt";
import type { FAQ } from "./Questions";
import type { ReceivingAccount, PaymentTransactionItem } from "@/api/types";

type Detail = {
  inquiry: { customerId: string; status: string; quotedTotalEtb?: number; checkoutHoldExpiresAt?: string };
  messages: {
    id: string;
    senderId: string;
    content: string;
    attachmentUrl?: string | null;
    quotedTotalEtb?: number;
    quotedDepositEtb?: number;
    createdAt: string;
  }[];
  faqs: FAQ[];
  payments: PaymentTransactionItem[];
  receivingAccounts: ReceivingAccount[];
  priceFloor: { minAgreedTotalEtb: number };
};
export function VendorThread({ id }: { id: string }) {
  const t = useT();
  const { account } = useAuth();
  const client = useQueryClient();
  const path = "/api/vendor-inquiries/" + encodeURIComponent(id);
  const q = useQuery({
    queryKey: ["vendorDetail", account?.id, id],
    queryFn: () => api<Detail>(path),
    refetchInterval: 12000,
  });
  const [text, type] = useState(""),
    [quote, total] = useState(""),
    [deposit, part] = useState("");
  const [selected, choose] = useState(""),
    [ref, reference] = useState(""),
    [reason, explain] = useState("");
  const [amount, paid] = useState(""),
    [price, agree] = useState("");
  const attachment = useMutation({ mutationFn: pickReceipt });
  const upload = useMutation({ mutationFn: pickReceipt });
  const refresh = async () => {
    await Promise.all(
      ["vendorDetail", "vendorInquiry", "partnerInquiries", "customerVendorInquiries", "payments"].map(
        (key) => client.invalidateQueries({ queryKey: [key] }),
      ),
    );
  };
  const socket = useChatSocket({
    enabled: !!account && q.isSuccess,
    threadKind: "vendor",
    threadId: id,
    onRefresh: refresh,
  });
  const send = useMutation({
    mutationFn: (faq?: FAQ) =>
      api(path + "/messages", {
        method: "POST",
        body: {
          attachmentUrl: faq ? undefined : attachment.data,
          content: faq?.question ?? text.trim(),
          faqId: faq?.id,
          quotedTotalEtb: quote ? Number(quote) : undefined,
          quotedDepositEtb: deposit ? Number(deposit) : undefined,
        },
      }),
    onSuccess: () => {
      socket.sendTyping(false);
      attachment.reset();
      type("");
      total("");
      part("");
      return refresh();
    },
  });
  const action = useMutation({
    mutationFn: (task: () => Promise<unknown>) => task(),
    onSuccess: async () => {
      reference("");
      explain("");
      upload.reset();
      await refresh();
    },
  });
  if (q.isPending) return <LoadingView />;
  if (q.isError) return <ErrorView error={q.error} onRetry={q.refetch} />;
  const d = q.data,
    customer = d.inquiry.customerId === account?.id;
  const dest = d.receivingAccounts.find((a) => a.id === selected);
  const expires = d.inquiry.checkoutHoldExpiresAt;
  const valid =
    Number.isSafeInteger(+price) &&
    +price >= d.priceFloor.minAgreedTotalEtb &&
    Number.isSafeInteger(+amount) &&
    +amount > 0 &&
    +amount <= +price;
  return (
    <>
      <Card style={{ gap: 12 }}>
        <Text variant="heading">{t("s_conversation")}</Text>
        {d.messages.map((m) => (
          <View key={m.id}>
            <Text variant="caption">
              {m.senderId === account?.id ? "You" : customer ? "Vendor" : "Customer"} ·{" "}
              {new Date(m.createdAt).toLocaleString()}
            </Text>
            <Text selectable>{m.content}</Text>
            <Attachment url={m.attachmentUrl} />
            {m.quotedTotalEtb ? (
              <Text variant="label">
                Quote ETB {m.quotedTotalEtb} · Deposit ETB {m.quotedDepositEtb ?? 0}
              </Text>
            ) : null}
          </View>
        ))}
        {customer ? (
          d.faqs.map((f) => (
            <Button
              key={f.id}
              variant="secondary"
              title={f.question}
              disabled={send.isPending}
              onPress={() => send.mutate(f)}
            />
          ))
        ) : (
          <>
            <Field label={t("s_quote_etb")} keyboardType="number-pad" value={quote} onChangeText={total} />
            <Field label={t("s_deposit_etb")} keyboardType="number-pad" value={deposit} onChangeText={part} />
          </>
        )}
        {socket.otherPartyTyping ? <Text variant="caption">{t("s_typing")}</Text> : null}
        <Field
          label={t("message")}
          multiline
          value={text}
          onChangeText={(s) => {
            type(s);
            socket.sendTyping(!!s.trim());
          }}
        />
        <Button
          title={attachment.data ? "Remove attachment" : "Attach image or PDF"}
          variant="secondary"
          loading={attachment.isPending}
          onPress={() => (attachment.data ? attachment.reset() : attachment.mutate())}
        />
        {attachment.error ? <Notice tone="danger">{attachment.error.message}</Notice> : null}
        <Button
          title={t("send")}
          disabled={
            send.isPending ||
            attachment.isPending ||
            !text.trim() ||
            (!!quote && (!Number.isSafeInteger(+quote) || +quote <= 0)) ||
            (!!deposit && (!Number.isSafeInteger(+deposit) || +deposit < 0 || +deposit > +quote))
          }
          onPress={() => send.mutate(undefined)}
        />
        {send.error ? <Notice tone="danger">{send.error.message}</Notice> : null}
      </Card>
      <Card style={{ gap: 12 }}>
        <Text variant="heading">{t("s_payments_for_this_inquiry")}</Text>
        {d.payments.map((p) => (
          <View key={p.id} style={{ gap: 8 }}>
            <Text>
              ETB {p.amountEtb} · {p.status.replaceAll("_", " ")} · {p.referenceCode}
            </Text>
            <Attachment url={p.receiptImageUrl} />
            {p.status === "pending_verification" ? (
              <>
                <Field
                  label={customer ? "Dispute reason" : "Reason if rejecting"}
                  value={reason}
                  onChangeText={explain}
                />
                {customer ? (
                  p.customerDisputedAt ? (
                    <Text>{t("s_disputed")}</Text>
                  ) : (
                    <Button
                      title={t("s_dispute_transfer")}
                      disabled={!reason.trim() || action.isPending}
                      onPress={() => action.mutate(() => paymentApi.dispute(p.id, reason.trim()))}
                    />
                  )
                ) : (
                  <>
                    <Button
                      title={t("s_confirm_payment")}
                      disabled={action.isPending}
                      onPress={() =>
                        Alert.alert(t("s_confirm_funds_received"), t("s_etb") + p.amountEtb, [
                          { text: t("cancel") },
                          {
                            text: t("confirm"),
                            onPress: () => action.mutate(() => paymentApi.verify(p.id, "approve")),
                          },
                        ])
                      }
                    />
                    <Button
                      title={t("bdReject")}
                      variant="secondary"
                      disabled={!reason.trim() || action.isPending}
                      onPress={() => action.mutate(() => paymentApi.verify(p.id, "reject", reason.trim()))}
                    />
                  </>
                )}
              </>
            ) : null}
          </View>
        ))}
        {customer && d.inquiry.status !== "declined" ? (
          <>
            {expires && Date.parse(expires) > Date.now() ? (
              <>
                <Text>Checkout held until {new Date(expires).toLocaleString()}</Text>
                {!d.receivingAccounts.length ? (
                  <Notice tone="warning">{t("s_no_receiving_account_available")}</Notice>
                ) : null}
                {d.receivingAccounts.map((a) => (
                  <Chip
                    key={a.id}
                    label={[a.bankName || a.provider, a.accountHolderName, a.accountNumber].join(" · ")}
                    selected={selected === a.id}
                    onPress={() => choose(a.id)}
                  />
                ))}
                <Field
                  label={"Agreed total (minimum ETB " + d.priceFloor.minAgreedTotalEtb + ")"}
                  value={price}
                  onChangeText={agree}
                  keyboardType="number-pad"
                />
                <Field
                  label={t("s_transferred_etb")}
                  value={amount}
                  onChangeText={paid}
                  keyboardType="number-pad"
                />
                <Field label={t("s_transfer_reference_optional")} value={ref} onChangeText={reference} />
                <Button
                  title={upload.data ? "Remove receipt" : "Attach receipt (required)"}
                  variant="secondary"
                  disabled={upload.isPending}
                  onPress={() => (upload.data ? upload.reset() : upload.mutate())}
                />
                {upload.error ? <Notice tone="danger">{upload.error.message}</Notice> : null}
                <Button
                  title={t("s_submit_for_verification")}
                  disabled={action.isPending || upload.isPending || !valid || !dest || !upload.data}
                  onPress={() => {
                    if (dest)
                      action.mutate(() =>
                        paymentApi.submit({
                          vendorInquiryId: id,
                          purpose: "vendor_deal_payment",
                          provider: dest.provider,
                          receivingAccountId: dest.id,
                          amountEtb: +amount,
                          agreedTotalEtb: +price,
                          referenceCode: ref.trim(),
                          receiptImageUrl: upload.data,
                        }),
                      );
                  }}
                />
              </>
            ) : (
              <Button
                title={t("s_start_checkout")}
                disabled={action.isPending}
                onPress={() =>
                  action.mutate(() => paymentApi.checkoutHold({ partnerType: "vendor", vendorInquiryId: id }))
                }
              />
            )}
          </>
        ) : null}
        {action.error ? <Notice tone="danger">{action.error.message}</Notice> : null}
      </Card>
    </>
  );
}
