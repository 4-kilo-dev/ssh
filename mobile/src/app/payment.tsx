import { useT } from "@/i18n";
import { pickReceipt } from "@/api/receipt";
import { partnerApi } from "@/api/partner";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { customerApi, etb, humanize, type PaymentInput, type PaymentPurpose } from "@/api/customer";
import { useAuth } from "@/auth/AuthProvider";
import { CustomerPage } from "@/features/CustomerPage";
import { PaymentRecord } from "@/features/PaymentRecord";
import { Card, Notice, layout } from "@/ui/Layout";
import { Text } from "@/ui/Text";
import { Field } from "@/ui/Field";
import { Chip } from "@/ui/Chip";
import { Button } from "@/ui/Button";
import { ErrorView, LoadingView, useErrorMessage } from "@/ui/States";

export default function PaymentScreen() {
  const t = useT();
  const params = useLocalSearchParams<{
    bookingId?: string;
    purpose?: string;
    partnerType?: string;
    partnerId?: string;
    targetReferenceId?: string;
    amountEtb?: string;
  }>();
  const { account } = useAuth();
  const router = useRouter();
  const client = useQueryClient();
  const errorMessage = useErrorMessage();
  const upload = useMutation({ mutationFn: pickReceipt });
  const platform = useQuery({
    queryKey: ["partnerSubscriptions", account?.id],
    queryFn: partnerApi.subscriptions,
    enabled: !!account && !params.bookingId,
  });
  const settings = platform.data?.settings;
  const [amount, setAmount] = useState(params.amountEtb || "");
  const [provider, setProvider] = useState<PaymentInput["provider"]>("telebirr");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [validation, setValidation] = useState("");
  const q = useQuery({
    queryKey: ["checkout", account?.id, params.bookingId],
    queryFn: () => customerApi.checkout(params.bookingId!),
    enabled: Boolean(account && params.bookingId),
  });
  const info = q.data;
  useEffect(() => {
    if (info) setAmount(String(info.booking.depositRemainingEtb || info.booking.totalRemainingEtb));
  }, [info]);
  const split = info?.settlement.effectiveSettlementMode === "gateway_split";
  const purpose = (
    params.bookingId
      ? info && info.booking.depositRemainingEtb <= 0
        ? "booking_balance"
        : "booking_deposit"
      : params.purpose === "subscription"
        ? "annual_subscription"
        : params.purpose
  ) as PaymentPurpose;
  const supported = [
    "booking_deposit",
    "booking_balance",
    "annual_subscription",
    "premium_boost",
    "credit_topup",
  ].includes(purpose);
  const mutation = useMutation({
    mutationFn: customerApi.pay,
    onSuccess: async () => {
      await Promise.all(
        [
          "payments",
          "checkout",
          "bookings",
          "booking",
          "myEvent",
          "partnerFinance",
          "partner",
          "partnerPayments",
          "credit-wallet",
          "partnerSubscriptions",
        ].map((key) => client.invalidateQueries({ queryKey: [key] })),
      );
    },
  });
  const submit = () => {
    setValidation("");
    const parsed = amount.trim() ? Number(amount) : undefined;
    if (
      ((params.bookingId || purpose === "credit_topup") && parsed === undefined) ||
      (parsed !== undefined && (!Number.isSafeInteger(parsed) || parsed <= 0))
    )
      return setValidation(t("s_enter_a_positive_whole_birr_amount"));
    if (info && parsed !== undefined && parsed > info.booking.totalRemainingEtb)
      return setValidation(t("s_the_amount_cannot_exceed_the_remaini"));
    if (!upload.data) return setValidation(t("s_attach_a_receipt_to_submit_your_paym"));
    if (!supported) return setValidation(t("s_choose_a_booking_or_a_partner_bill_b"));
    mutation.mutate({
      purpose,
      provider: split ? "gateway_split" : provider,
      bookingId: params.bookingId,
      partnerType:
        params.partnerType === "venue" || params.partnerType === "vendor" ? params.partnerType : undefined,
      partnerId: params.partnerId,
      targetReferenceId: params.targetReferenceId,
      amountEtb: parsed,
      receiptImageUrl: upload.data,
      referenceCode: reference.trim() || undefined,
      receiptNote: note.trim() || undefined,
    });
  };
  const receiving = info?.settlement.receivingAccounts;
  const noBalance = info && (info.booking.status === "cancelled" || info.booking.totalRemainingEtb <= 0);
  return (
    <CustomerPage title={t("s_payment_details")} refresh={params.bookingId ? q.refetch : undefined}>
      {params.bookingId && q.isPending ? (
        <LoadingView />
      ) : params.bookingId && q.isError ? (
        <ErrorView error={q.error} onRetry={q.refetch} />
      ) : mutation.data ? (
        <>
          <Notice tone="success">
            {mutation.data.checkoutSession
              ? "Payment intent recorded. Gateway confirmation is still required; no money has been collected in this app."
              : "Transfer reference submitted. Your payment is awaiting verification."}
          </Notice>
          <PaymentRecord payment={mutation.data.payment} />
          {mutation.data.checkoutSession ? (
            <Text selectable>Gateway reference: {mutation.data.checkoutSession.txRef}</Text>
          ) : null}
          <Button title={t("paymentHistory")} onPress={() => router.replace("/payments")} />
        </>
      ) : (
        <>
          <Text variant="heading">{supported ? humanize(purpose) : "Select a booking or bill"}</Text>
          {info ? (
            <Card>
              <Text>Total: {etb(info.booking.subtotalEtb)}</Text>
              <Text>Deposit required: {etb(info.booking.depositRequiredEtb)}</Text>
              <Text>Verified payments: {etb(info.booking.amountPaidEtb)}</Text>
              <Text>Remaining: {etb(info.booking.totalRemainingEtb)}</Text>
              {info.booking.holdExpiresAt ? (
                <Text>Hold expires: {new Date(info.booking.holdExpiresAt).toLocaleString()}</Text>
              ) : null}
            </Card>
          ) : null}
          {receiving?.type === "platform" ? (
            <Card>
              <Text variant="heading">{t("s_platform_receiving_accounts")}</Text>
              {receiving.telebirrMerchantCode ? (
                <Text selectable>Telebirr merchant: {receiving.telebirrMerchantCode}</Text>
              ) : null}
              {receiving.telebirrPhone ? (
                <Text selectable>Telebirr phone: {receiving.telebirrPhone}</Text>
              ) : null}
              {receiving.cbeAccountNumber ? (
                <Text selectable>
                  CBE: {receiving.cbeAccountNumber} · {receiving.cbeAccountHolder}
                </Text>
              ) : null}
            </Card>
          ) : null}
          {receiving?.type === "venue" ? (
            <Card>
              <Text variant="heading">Pay {receiving.venueName}</Text>
              {receiving.accounts?.map((a) => (
                <Text key={a.id} selectable>
                  {a.provider.toUpperCase()}: {a.accountNumber} · {a.accountHolderName}
                </Text>
              ))}
            </Card>
          ) : null}
          {noBalance ? (
            <Notice tone="info">
              {info.booking.status === "cancelled"
                ? "This booking was cancelled. Payment submission is unavailable."
                : "The booking has no remaining balance."}
            </Notice>
          ) : supported ? (
            <>
              <Notice tone="info">
                {split
                  ? "The backend can record a gateway payment intent. It does not provide a hosted checkout link. Creating an intent does not complete a payment."
                  : "Transfer funds through your payment provider, then submit the receipt reference here. Only verified payments reduce your balance."}
              </Notice>
              {!params.bookingId && settings ? (
                <Card>
                  <Text variant="heading">{t("s_platform_receiving_accounts")}</Text>
                  <Text selectable>
                    Telebirr · {settings.platformTelebirrMerchantCode} {settings.platformTelebirrPhone}
                  </Text>
                  <Text selectable>
                    CBE · {settings.platformCbeAccountNumber} {settings.platformCbeAccountHolder}
                  </Text>
                </Card>
              ) : null}
              {!split ? (
                <View style={layout.wrap}>
                  {(["telebirr", "cbe", "bank_transfer"] as const).map((p) => (
                    <Chip
                      key={p}
                      label={humanize(p)}
                      selected={provider === p}
                      onPress={() => setProvider(p)}
                    />
                  ))}
                </View>
              ) : null}
              <Field
                label={
                  params.bookingId || purpose === "credit_topup"
                    ? "Amount (ETB)"
                    : "Transferred amount (ETB, optional)"
                }
                value={amount}
                onChangeText={setAmount}
                keyboardType="number-pad"
              />
              {!split ? (
                <Field
                  label={t("s_transfer_reference_ft_code")}
                  value={reference}
                  onChangeText={setReference}
                  autoCapitalize="none"
                  maxLength={200}
                />
              ) : null}
              <Button
                variant="secondary"
                title={upload.data ? "Remove receipt" : "Attach receipt (required)"}
                loading={upload.isPending}
                onPress={() => (upload.data ? upload.reset() : upload.mutate())}
              />
              {upload.error ? <Notice tone="danger">{upload.error.message}</Notice> : null}
              <Field
                label={t("s_receipt_note_optional")}
                value={note}
                onChangeText={setNote}
                multiline
                maxLength={2000}
              />
              {validation || mutation.isError ? (
                <Notice tone="danger">{validation || errorMessage(mutation.error)}</Notice>
              ) : null}
              <Button
                disabled={upload.isPending || !upload.data}
                title={split ? "Create payment intent" : "Submit transfer reference"}
                loading={mutation.isPending}
                onPress={submit}
              />
            </>
          ) : (
            <Button title={t("bookingsTitle")} onPress={() => router.push("/(customer)/bookings")} />
          )}
          {info?.existingPayments.length ? <Text variant="heading">{t("s_previous_submissions")}</Text> : null}
          {info?.existingPayments.map((p) => (
            <PaymentRecord key={p.id} payment={p} link={false} />
          ))}
        </>
      )}
    </CustomerPage>
  );
}
