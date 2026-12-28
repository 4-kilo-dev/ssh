import { Attachment } from "@/features/Attachment";
import { pickReceipt } from "@/api/receipt";
import { useState } from "react";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { bookingApi, paymentApi } from "@/api/endpoints";
import { etb } from "@/api/customer";
import { keys, useBooking, useChats } from "@/api/queries";
import type { Booking } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { useLocale } from "@/i18n";
import { colors, radius, space } from "@/theme";
import { Button } from "@/ui/Button";
import { Chip } from "@/ui/Chip";
import { Field } from "@/ui/Field";
import { Card, InfoRow, Notice, layout } from "@/ui/Layout";
import { RemoteImage } from "@/ui/Remote";
import { ErrorView, LoadingView, useErrorMessage } from "@/ui/States";
import { StatusPill } from "@/ui/StatusPill";
import { Text } from "@/ui/Text";
import { formatWhen } from "@/utils/format";
import { venueCover } from "@/utils/images";
import { callPhone } from "@/utils/links";
import { formatPhone } from "@/utils/phone";

/** Booking details. Shared by customers and venue managers (Confirm Paid, direct transfer reporting & dispute). */
export default function BookingScreen() {
  const { id, created } = useLocalSearchParams<{ id: string; created?: string }>();
  const { t, locale } = useLocale();
  const router = useRouter();
  const { account } = useAuth();
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const bookingQ = useBooking(id);
  const chats = useChats();

  const checkoutQ = useQuery({
    queryKey: ["checkout-info", id],
    queryFn: () => paymentApi.checkoutInfo({ bookingId: id }),
    enabled: Boolean(id && account),
  });

  const [payOpen, setPayOpen] = useState(false);
  const [destination, selectDestination] = useState("");
  const [reason, setReason] = useState("");
  const receipt = useMutation({ mutationFn: pickReceipt });
  const [agreedTotal, setAgreedTotal] = useState("");
  const [amountSent, setAmountSent] = useState("");
  const [refCode, setRefCode] = useState("");

  const onChanged = (updated: Booking) => {
    queryClient.setQueryData(keys.booking(id), (old: Booking | undefined) =>
      old ? { ...old, ...updated } : old,
    );
    queryClient.invalidateQueries({ queryKey: keys.bookings });
    queryClient.invalidateQueries({ queryKey: ["checkout-info", id] });
    queryClient.invalidateQueries({ queryKey: ["calendar"] });
    queryClient.invalidateQueries({ queryKey: ["myEvent"] });
    queryClient.invalidateQueries({ queryKey: ["checkout"] });
  };

  const cancel = useMutation({
    mutationFn: (reason: string) => bookingApi.cancel(id, reason),
    onSuccess: onChanged,
    onError: (err) => Alert.alert(errorMessage(err)),
  });
  const confirm = useMutation({
    mutationFn: () => bookingApi.confirm(id),
    onSuccess: onChanged,
    onError: (err) => Alert.alert(errorMessage(err)),
  });

  const submitTransfer = useMutation({
    mutationFn: async () => {
      const info = checkoutQ.data;
      const defaultTotal = info?.booking?.agreedTotalEtb || info?.booking?.subtotalEtb || 0;
      const parsedTotal = Number(agreedTotal || defaultTotal);
      const parsedSent = Number(amountSent || info?.booking?.depositRemainingEtb || parsedTotal);
      const accts = info?.settlement?.receivingAccounts?.accounts ?? [];
      const chosen = accts.find((a) => a.id === destination);
      if (!chosen) throw Error("Choose the receiving account.");
      if (
        !Number.isSafeInteger(parsedTotal) ||
        parsedTotal < (info?.settlement.priceFloor?.minAgreedTotalEtb ?? 1) ||
        !Number.isSafeInteger(parsedSent) ||
        parsedSent <= 0 ||
        parsedSent > parsedTotal - (info?.booking?.amountPaidEtb ?? 0)
      )
        throw Error("Check the agreed price and remaining balance.");
      if (!receipt.data) throw Error("Attach a receipt to submit this transfer.");
      await paymentApi.checkoutHold({ partnerType: "venue", bookingId: id });
      return paymentApi.submit({
        purpose: (info?.booking?.amountPaidEtb ?? 0) > 0 ? "booking_balance" : "booking_deposit",
        provider: chosen.provider,
        receiptImageUrl: receipt.data,
        bookingId: id,
        receivingAccountId: chosen?.id,
        agreedTotalEtb: parsedTotal,
        amountEtb: parsedSent,
        referenceCode: refCode.trim(),
      });
    },
    onSuccess: () => {
      setPayOpen(false);
      setRefCode("");
      receipt.reset();
      queryClient.invalidateQueries({ queryKey: ["checkout-info", id] });
      queryClient.invalidateQueries({ queryKey: keys.booking(id) });
      Alert.alert("Receipt submitted for venue verification.");
    },
    onError: (err) => Alert.alert(errorMessage(err)),
  });

  const verifyTransfer = useMutation({
    mutationFn: ({ paymentId, action }: { paymentId: string; action: "approve" | "reject" }) =>
      paymentApi.verify(paymentId, action, action === "reject" ? reason.trim() : undefined),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["checkout-info", id] });
      queryClient.invalidateQueries({ queryKey: keys.booking(id) });
      Alert.alert("Payment status updated.");
    },
    onError: (err) => Alert.alert(errorMessage(err)),
  });

  const disputeTransfer = useMutation({
    mutationFn: (paymentId: string) => paymentApi.dispute(paymentId, reason.trim()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["checkout-info", id] });
      Alert.alert("Dispute escalated to Yabota Operations.");
    },
    onError: (err) => Alert.alert(errorMessage(err)),
  });

  if (bookingQ.isPending) return <LoadingView />;
  if (bookingQ.isError || !bookingQ.data)
    return <ErrorView error={bookingQ.error} onRetry={() => bookingQ.refetch()} />;

  const b = bookingQ.data;
  const isManager =
    b.customerId !== account?.id &&
    (account?.role === "venue_manager" || account?.role === "super_admin" || account?.role === "ops_admin");
  const ended = new Date(b.endTime).getTime() < Date.now();
  const canCancel = b.status !== "cancelled" && !ended;
  const when = formatWhen(b.startTime, b.endTime, locale, (k) => t(`part_${k}`));
  const checkout = checkoutQ.data;
  const accountsList = checkout?.settlement?.receivingAccounts?.accounts ?? [];
  const existingPayments = checkout?.existingPayments ?? [];
  const pendingPayments = existingPayments.filter((p) => p.status === "pending_verification");

  const explain =
    b.status === "requested"
      ? isManager
        ? t("explain_requested_manager")
        : t("explain_requested_customer")
      : b.status === "confirmed"
        ? t("explain_confirmed")
        : t("explain_cancelled");

  const askCancel = () =>
    Alert.alert(isManager ? t("declineConfirmTitle") : t("cancelConfirmTitle"), t("cancelConfirmBody"), [
      { text: t("keepBooking"), style: "cancel" },
      {
        text: isManager ? t("decline") : t("cancelBooking"),
        style: "destructive",
        onPress: () => cancel.mutate(isManager ? t("declinedByVenue") : t("cancelledByCustomer")),
      },
    ]);

  const messageVenue = () => {
    const existing = chats.data?.find((c) => c.venueId === b.venueId);
    if (existing) router.push(`/chat/${existing.id}`);
    else router.push({ pathname: "/chat/new", params: { venueId: b.venueId } });
  };

  return (
    <ScrollView style={layout.screen} contentContainerStyle={styles.content}>
      {created ? <Notice tone="success">{t("requestSent")}</Notice> : null}

      <Card style={styles.gap}>
        {b.venue && !isManager ? <RemoteImage uri={venueCover(b.venue)} style={styles.image} /> : null}
        <StatusPill status={b.status} />
        <Text variant="title">{isManager ? (b.customer?.name ?? t("customer")) : (b.venue?.name ?? "")}</Text>
        <Text color={colors.muted}>{explain}</Text>
        {b.status === "cancelled" && b.cancellationReason ? (
          <Text variant="caption">
            {t("reason")}: {b.cancellationReason}
          </Text>
        ) : null}
      </Card>

      <Card>
        <InfoRow icon="calendar-outline" label={t("when")} value={when} />
        <InfoRow
          icon="business-outline"
          label={t("where")}
          value={[b.venue?.name, b.hallNames.join(", ")].filter(Boolean).join(" · ")}
        />
        {b.guestCount > 0 ? (
          <InfoRow icon="people-outline" label={t("guests")} value={t("guestsCount", { n: b.guestCount })} />
        ) : null}
        {checkout?.booking ? (
          <InfoRow
            icon="cash-outline"
            label="Payment Progress"
            value={`Paid ETB ${checkout.booking.amountPaidEtb.toLocaleString()} / Agreed ETB ${checkout.booking.agreedTotalEtb.toLocaleString()}`}
          />
        ) : null}
        {b.notes ? <InfoRow icon="document-text-outline" label={t("notes")} value={b.notes} /> : null}
        {isManager && b.customer ? (
          <InfoRow
            icon="person-outline"
            label={t("customer")}
            value={`${b.customer.name}${b.customer.phone ? ` · ${formatPhone(b.customer.phone)}` : ""}`}
          />
        ) : null}
      </Card>

      <Card style={styles.gap}>
        <Text variant="heading">Booking charges</Text>
        {b.packageName ? <Text>Package: {b.packageName}</Text> : null}
        <Text>Total: {etb(b.subtotalEtb)}</Text>
        <Text>Deposit required: {etb(b.depositRequiredEtb)}</Text>
        <Text>Verified payments: {etb(b.amountPaidEtb)}</Text>
        <Text>Balance: {etb(Math.max(0, (b.subtotalEtb ?? 0) - (b.amountPaidEtb ?? 0)))}</Text>
        {checkout?.booking?.checkoutHoldExpiresAt &&
        Date.parse(checkout.booking.checkoutHoldExpiresAt) > Date.now() ? (
          <Notice>
            Checkout hold until {new Date(checkout.booking.checkoutHoldExpiresAt).toLocaleString()}
          </Notice>
        ) : null}
        {b.status === "requested" && b.holdExpiresAt && Date.parse(b.holdExpiresAt) > Date.now() ? (
          <Notice tone="warning">{`Provisional hold expires ${new Date(b.holdExpiresAt).toLocaleString()}. Submit the required deposit reference and await verification.`}</Notice>
        ) : null}
      </Card>
      {checkoutQ.isError ? <ErrorView error={checkoutQ.error} onRetry={checkoutQ.refetch} /> : null}
      {existingPayments
        .filter((p) => p.status !== "pending_verification")
        .map((p) => (
          <Card key={p.id}>
            <Text>
              {etb(p.amountEtb)} · {p.status} · {p.referenceCode}
            </Text>
            <Attachment url={p.receiptImageUrl} />
          </Card>
        ))}
      {pendingPayments.length > 0 ? (
        <Card style={styles.gap}>
          <Text variant="heading">Pending Direct Transfers</Text>
          {pendingPayments.map((p) => (
            <View key={p.id} style={styles.transferItem}>
              <Text variant="label">
                ETB {p.amountEtb.toLocaleString()} ({p.provider.toUpperCase()}) · Ref: {p.referenceCode}
              </Text>
              <Attachment url={p.receiptImageUrl} />
              {isManager ? (
                <View style={{ gap: 8 }}>
                  <Field label="Reason if rejecting" value={reason} onChangeText={setReason} />
                  <View style={layout.row}>
                    <Button
                      title="Confirm Paid"
                      compact
                      loading={verifyTransfer.isPending}
                      onPress={() =>
                        Alert.alert("Confirm funds received?", etb(p.amountEtb), [
                          { text: "Cancel" },
                          {
                            text: "Confirm",
                            onPress: () => verifyTransfer.mutate({ paymentId: p.id, action: "approve" }),
                          },
                        ])
                      }
                      style={layout.flex}
                    />
                    <Button
                      title="Reject"
                      disabled={!reason.trim()}
                      compact
                      variant="danger"
                      loading={verifyTransfer.isPending}
                      onPress={() => verifyTransfer.mutate({ paymentId: p.id, action: "reject" })}
                      style={layout.flex}
                    />
                  </View>
                </View>
              ) : !p.customerDisputedAt ? (
                <>
                  {" "}
                  <Field label="Dispute reason" value={reason} onChangeText={setReason} />
                  <Button
                    disabled={!reason.trim()}
                    title="Dispute / Not Confirmed Yet"
                    compact
                    variant="secondary"
                    loading={disputeTransfer.isPending}
                    onPress={() => disputeTransfer.mutate(p.id)}
                  />
                </>
              ) : (
                <Text variant="caption" color={colors.warning}>
                  Escalated to Yabota Operations
                </Text>
              )}
            </View>
          ))}
        </Card>
      ) : null}

      {!isManager && payOpen && checkout?.booking ? (
        <Card style={styles.gap}>
          <Text variant="heading">Report Direct Transfer</Text>
          {accountsList.length > 0 ? (
            accountsList.map((a) => (
              <Text key={a.id} variant="caption">
                {a.bankName || a.provider.toUpperCase()}: {a.accountNumber} ({a.accountHolderName})
              </Text>
            ))
          ) : (
            <Notice tone="warning">No receiving accounts listed yet.</Notice>
          )}
          <View style={layout.wrap}>
            {accountsList.map((a) => (
              <Chip
                key={a.id}
                label={a.provider + " · " + a.accountNumber}
                selected={destination === a.id}
                onPress={() => selectDestination(a.id)}
              />
            ))}
          </View>
          <Field
            label={`Total Agreed Price (Min ETB ${(checkout.settlement.priceFloor?.minAgreedTotalEtb ?? 1).toLocaleString()})`}
            value={agreedTotal}
            onChangeText={setAgreedTotal}
            keyboardType="numeric"
            placeholder={String(checkout.booking.agreedTotalEtb)}
          />
          <Field
            label="Amount Sent Now (ETB)"
            value={amountSent}
            onChangeText={setAmountSent}
            keyboardType="numeric"
            placeholder={String(checkout.booking.depositRemainingEtb || checkout.booking.agreedTotalEtb)}
          />
          <Field
            label="Transaction reference (optional)"
            value={refCode}
            onChangeText={setRefCode}
            placeholder="FT26330... or Telebirr ID"
          />
          <Button
            title={receipt.data ? "Remove receipt" : "Attach receipt (required)"}
            variant="secondary"
            disabled={receipt.isPending}
            onPress={() => (receipt.data ? receipt.reset() : receipt.mutate())}
          />
          {receipt.error ? <Notice tone="danger">{receipt.error.message}</Notice> : null}
          <Button
            disabled={!destination || receipt.isPending || !receipt.data}
            title={submitTransfer.isPending ? "Submitting..." : "Submit Transfer Reference"}
            loading={submitTransfer.isPending}
            onPress={() => submitTransfer.mutate()}
          />
        </Card>
      ) : null}

      <View style={styles.actions}>
        {isManager ? (
          <>
            {b.status === "requested" ? (
              <Button
                title={t("confirm")}
                icon="checkmark"
                loading={confirm.isPending}
                onPress={() => confirm.mutate()}
              />
            ) : null}
            {b.customer?.phone ? (
              <Button
                title={`${t("call")} ${b.customer.name}`}
                icon="call-outline"
                variant="secondary"
                onPress={() => callPhone(b.customer!.phone!, t("cannotOpen"))}
              />
            ) : null}
            {canCancel ? (
              <Button
                title={t("decline")}
                icon="close"
                variant="danger"
                loading={cancel.isPending}
                onPress={askCancel}
              />
            ) : null}
          </>
        ) : (
          <>
            {b.status !== "cancelled" && (checkout?.booking?.totalRemainingEtb ?? 1) > 0 ? (
              <Button
                disabled={!checkout?.booking || checkoutQ.isFetching}
                title={payOpen ? "Hide Payment Form" : "Proceed to Payment"}
                icon="card-outline"
                onPress={() => {
                  if (!payOpen && checkout?.booking) {
                    setAgreedTotal(
                      String(checkout.booking.agreedTotalEtb || checkout.booking.subtotalEtb || ""),
                    );
                    setAmountSent(
                      String(
                        checkout.booking.depositRemainingEtb || checkout.booking.totalRemainingEtb || "",
                      ),
                    );
                  }
                  setPayOpen((v) => !v);
                }}
              />
            ) : null}
            <Button
              title={t("messageVenue")}
              icon="chatbubble-outline"
              variant="secondary"
              onPress={messageVenue}
            />
            {canCancel ? (
              <Button
                title={t("cancelBooking")}
                icon="close"
                variant="danger"
                loading={cancel.isPending}
                onPress={askCancel}
              />
            ) : null}
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.md, paddingBottom: space.xxl * 2 },
  gap: { gap: space.sm },
  image: { width: "100%", aspectRatio: 16 / 9, borderRadius: radius.md, marginBottom: space.sm },
  actions: { gap: space.md, marginTop: space.sm },
  transferItem: { gap: space.xs, paddingTop: space.xs, borderTopWidth: 1, borderTopColor: colors.line },
});
