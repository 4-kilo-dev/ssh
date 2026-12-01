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
  const params = useLocalSearchParams<{ bookingId?: string; purpose?: string; partnerType?: string; partnerId?: string; targetReferenceId?: string; amountEtb?: string }>();
  const { account } = useAuth();
  const router = useRouter();
  const client = useQueryClient();
  const errorMessage = useErrorMessage();
  const [amount, setAmount] = useState(params.amountEtb || "");
  const [provider, setProvider] = useState<PaymentInput["provider"]>("telebirr");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [validation, setValidation] = useState("");
  const q = useQuery({ queryKey: ["checkout", account?.id, params.bookingId], queryFn: () => customerApi.checkout(params.bookingId!), enabled: Boolean(account && params.bookingId) });
  const info = q.data;
  useEffect(() => { if (info) setAmount(String(info.booking.depositRemainingEtb || info.booking.totalRemainingEtb)); }, [info]);
  const split = info?.settlement.effectiveSettlementMode === "gateway_split";
  const purpose = (params.bookingId ? info && info.booking.depositRemainingEtb <= 0 ? "booking_balance" : "booking_deposit" : params.purpose === "subscription" ? "annual_subscription" : params.purpose) as PaymentPurpose;
  const supported = ["booking_deposit", "booking_balance", "annual_subscription", "premium_boost", "fee_statement"].includes(purpose);
  const mutation = useMutation({ mutationFn: customerApi.pay, onSuccess: async () => {
    await Promise.all(["payments", "checkout", "bookings", "booking", "myEvent", "partnerFinance", "partner"].map((key) => client.invalidateQueries({ queryKey: [key] })));
  } });
  const submit = () => {
    setValidation("");
    const parsed = amount.trim() ? Number(amount) : undefined;
    if ((params.bookingId && parsed === undefined) || (parsed !== undefined && (!Number.isSafeInteger(parsed) || parsed <= 0))) return setValidation("Enter a positive whole-Birr amount.");
    if (info && parsed !== undefined && parsed > info.booking.totalRemainingEtb) return setValidation("The amount cannot exceed the remaining booking balance.");
    if (!split && !reference.trim()) return setValidation("Enter the transfer reference or FT code from your payment receipt.");
    if (!supported) return setValidation("Choose a booking or a partner bill before submitting a payment.");
    mutation.mutate({ purpose, provider: split ? "gateway_split" : provider, bookingId: params.bookingId,
      partnerType: params.partnerType === "venue" || params.partnerType === "vendor" ? params.partnerType : undefined,
      partnerId: params.partnerId, targetReferenceId: params.targetReferenceId, amountEtb: parsed,
      referenceCode: reference.trim() || undefined, receiptNote: note.trim() || undefined });
  };
  const receiving = info?.settlement.receivingAccounts;
  const noBalance = info && (info.booking.status === "cancelled" || info.booking.totalRemainingEtb <= 0);
  return <CustomerPage title="Payment details" refresh={params.bookingId ? q.refetch : undefined}>
    {params.bookingId && q.isPending ? <LoadingView /> : params.bookingId && q.isError ? <ErrorView error={q.error} onRetry={q.refetch} /> : mutation.data ? <>
      <Notice tone="success">{mutation.data.checkoutSession ? "Payment intent recorded. Gateway confirmation is still required; no money has been collected in this app." : "Transfer reference submitted. Your payment is awaiting verification."}</Notice>
      <PaymentRecord payment={mutation.data.payment} />
      {mutation.data.checkoutSession ? <Text selectable>Gateway reference: {mutation.data.checkoutSession.txRef}</Text> : null}
      <Button title="Payment history" onPress={() => router.replace("/payments")} />
    </> : <>
      <Text variant="heading">{supported ? humanize(purpose) : "Select a booking or bill"}</Text>
      {info ? <Card><Text>Total: {etb(info.booking.subtotalEtb)}</Text><Text>Deposit required: {etb(info.booking.depositRequiredEtb)}</Text><Text>Verified payments: {etb(info.booking.amountPaidEtb)}</Text><Text>Remaining: {etb(info.booking.totalRemainingEtb)}</Text>{info.booking.holdExpiresAt ? <Text>Hold expires: {new Date(info.booking.holdExpiresAt).toLocaleString()}</Text> : null}</Card> : null}
      {receiving?.type === "platform" ? <Card><Text variant="heading">Platform receiving accounts</Text>{receiving.telebirrMerchantCode ? <Text selectable>Telebirr merchant: {receiving.telebirrMerchantCode}</Text> : null}{receiving.telebirrPhone ? <Text selectable>Telebirr phone: {receiving.telebirrPhone}</Text> : null}{receiving.cbeAccountNumber ? <Text selectable>CBE: {receiving.cbeAccountNumber} · {receiving.cbeAccountHolder}</Text> : null}</Card> : null}
      {receiving?.type === "venue" ? <Card><Text variant="heading">Pay {receiving.venueName}</Text>{receiving.accounts?.map((a) => <Text key={a.id} selectable>{a.provider.toUpperCase()}: {a.accountNumber} · {a.accountHolderName}</Text>)}</Card> : null}
      {noBalance ? <Notice tone="info">{info.booking.status === "cancelled" ? "This booking was cancelled. Payment submission is unavailable." : "The booking has no remaining balance."}</Notice> : supported ? <>
        <Notice tone="info">{split ? "The backend can record a gateway payment intent. It does not provide a hosted checkout link. Creating an intent does not complete a payment." : "Transfer funds through your payment provider, then submit the receipt reference here. Only verified payments reduce your balance."}</Notice>
        {!params.bookingId ? <Notice tone="info">Submit a reference for the partner fee you have transferred. If you leave the amount blank, the backend uses the current subscription, boost or statement amount. Confirm receiving account details with support before transferring.</Notice> : null}
        {!split ? <View style={layout.wrap}>{(["telebirr", "cbe", "bank_transfer"] as const).map((p) => <Chip key={p} label={humanize(p)} selected={provider === p} onPress={() => setProvider(p)} />)}</View> : null}
        <Field label={params.bookingId ? "Amount (ETB)" : "Transferred amount (ETB, optional)"} value={amount} onChangeText={setAmount} keyboardType="number-pad" />
        {!split ? <Field label="Transfer reference / FT code" value={reference} onChangeText={setReference} autoCapitalize="none" maxLength={200} /> : null}
        <Field label="Receipt note (optional)" value={note} onChangeText={setNote} multiline maxLength={2000} />
        {validation || mutation.isError ? <Notice tone="danger">{validation || errorMessage(mutation.error)}</Notice> : null}
        <Button title={split ? "Create payment intent" : "Submit transfer reference"} loading={mutation.isPending} onPress={submit} />
      </> : <Button title="My bookings" onPress={() => router.push("/(customer)/bookings")} />}
      {info?.existingPayments.length ? <Text variant="heading">Previous submissions</Text> : null}
      {info?.existingPayments.map((p) => <PaymentRecord key={p.id} payment={p} link={false} />)}
    </>}
  </CustomerPage>;
}
