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
import { isCopyKey, useLocale, type CopyKey } from "@/i18n";
import { colors, radius, space } from "@/theme";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Notice, layout } from "@/ui/Layout";
import { Badge, DetailHeader, KeyValue, ListRow, Paragraph, RowGroup, SectionTitle, StatusBadge, label, work } from "@/ui/Work";
import { RemoteImage } from "@/ui/Remote";
import { ErrorView, LoadingView, useErrorMessage } from "@/ui/States";
import { StatusPill } from "@/ui/StatusPill";
import { Text } from "@/ui/Text";
import { formatWhen } from "@/utils/format";
import { venueCover } from "@/utils/images";
import { callPhone } from "@/utils/links";
import { formatPhone } from "@/utils/phone";

/** Booking details for customers and the venue side (confirm, transfer reporting and checks, disputes). */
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
      if (!chosen) throw Error(t("bdNeedAccount"));
      if (
        !Number.isSafeInteger(parsedTotal) ||
        parsedTotal < (info?.settlement.priceFloor?.minAgreedTotalEtb ?? 1) ||
        !Number.isSafeInteger(parsedSent) ||
        parsedSent <= 0 ||
        parsedSent > parsedTotal - (info?.booking?.amountPaidEtb ?? 0)
      )
        throw Error(t("bdCheckAmounts"));
      if (!receipt.data) throw Error(t("bdNeedReceipt"));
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
      Alert.alert(t("bdReceiptSent"));
    },
    onError: (err) => Alert.alert(errorMessage(err)),
  });

  const verifyTransfer = useMutation({
    mutationFn: ({ paymentId, action }: { paymentId: string; action: "approve" | "reject" }) =>
      paymentApi.verify(paymentId, action, action === "reject" ? reason.trim() : undefined),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["checkout-info", id] });
      queryClient.invalidateQueries({ queryKey: keys.booking(id) });
      Alert.alert(t("bdStatusUpdated"));
    },
    onError: (err) => Alert.alert(errorMessage(err)),
  });

  const disputeTransfer = useMutation({
    mutationFn: (paymentId: string) => paymentApi.dispute(paymentId, reason.trim()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["checkout-info", id] });
      Alert.alert(t("bdDisputeSent"));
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
  // Admins pass the venue-access check as concierge operators, so they keep the venue actions.
  const actingForVenue = isManager && (account?.role === "super_admin" || account?.role === "ops_admin");
  const depositVerified = (b.amountPaidEtb ?? 0) > 0;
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

  const payStatus = (st: string) => (isCopyKey(`pstatus_${st}`) ? t(`pstatus_${st}` as CopyKey) : label(st));
  const minTotal = checkout?.settlement.priceFloor?.minAgreedTotalEtb ?? 1;
  const missing = !destination ? t("bdNeedAccount") : !receipt.data ? t("bdNeedReceipt") : null;

  return (
    <ScrollView style={layout.screen} contentContainerStyle={work.content}>
      {created ? <Notice tone="success">{t("requestSent")}</Notice> : null}

      <View style={work.stack}>
        {b.venue && !isManager ? <RemoteImage uri={venueCover(b.venue)} style={styles.image} /> : null}
        <DetailHeader
          title={isManager ? (b.customer?.name ?? t("customer")) : (b.venue?.name ?? "")}
          subtitle={explain}
          badges={<StatusPill status={b.status} />}
        />
        {b.status === "cancelled" && b.cancellationReason ? <Notice>{`${t("reason")}: ${b.cancellationReason}`}</Notice> : null}
      </View>

      <RowGroup title={t("details")}>
        <KeyValue label={t("when")} value={when} />
        <KeyValue label={t("where")} value={[b.venue?.name, b.hallNames.join(", ")].filter(Boolean).join(" · ")} />
        {b.guestCount > 0 ? <KeyValue label={t("guests")} value={t("guestsCount", { n: b.guestCount })} /> : null}
        {checkout?.booking ? (
          <KeyValue
            label={t("bdPayment")}
            value={t("bdPaidOf", { paid: etb(checkout.booking.amountPaidEtb), total: etb(checkout.booking.agreedTotalEtb) })}
          />
        ) : null}
        {isManager && b.customer ? (
          <KeyValue label={t("customer")} value={`${b.customer.name}${b.customer.phone ? ` · ${formatPhone(b.customer.phone)}` : ""}`} />
        ) : null}
      </RowGroup>
      {b.notes ? (
        <RowGroup title={t("notes")}>
          <Paragraph>{b.notes}</Paragraph>
        </RowGroup>
      ) : null}

      <RowGroup title={t("bdCharges")}>
        {b.packageName ? <KeyValue label={t("bdPackage")} value={b.packageName} /> : null}
        <KeyValue label={t("bdTotal")} value={etb(b.subtotalEtb)} />
        <KeyValue label={t("bdDeposit")} value={etb(b.depositRequiredEtb)} />
        <KeyValue label={t("bdPaid")} value={etb(b.amountPaidEtb)} />
        <KeyValue label={t("bdBalance")} value={etb(Math.max(0, (b.subtotalEtb ?? 0) - (b.amountPaidEtb ?? 0)))} />
      </RowGroup>
      {checkout?.booking?.checkoutHoldExpiresAt && Date.parse(checkout.booking.checkoutHoldExpiresAt) > Date.now() ? (
        <Notice>{t("bdCheckoutHold", { date: new Date(checkout.booking.checkoutHoldExpiresAt).toLocaleString() })}</Notice>
      ) : null}
      {b.status === "requested" && b.holdExpiresAt && Date.parse(b.holdExpiresAt) > Date.now() ? (
        <Notice tone="warning">
          {t(isManager ? "holdManagerNotice" : "holdCustomerNotice", { date: new Date(b.holdExpiresAt).toLocaleString() })}
        </Notice>
      ) : null}
      {checkoutQ.isError ? <ErrorView error={checkoutQ.error} onRetry={checkoutQ.refetch} /> : null}

      {existingPayments.some((p) => p.status !== "pending_verification") ? (
        <RowGroup title={t("bdPayments")}>
          {existingPayments
            .filter((p) => p.status !== "pending_verification")
            .map((p) => (
              <View key={p.id}>
                <ListRow title={etb(p.amountEtb)} subtitle={p.referenceCode} badge={<StatusBadge status={p.status} text={payStatus(p.status)} />} />
                {p.receiptImageUrl ? (
                  <View style={styles.attachment}>
                    <Attachment url={p.receiptImageUrl} />
                  </View>
                ) : null}
              </View>
            ))}
        </RowGroup>
      ) : null}

      {pendingPayments.length > 0 ? (
        <RowGroup title={t("bdTransfersToCheck")}>
          {pendingPayments.map((p) => (
            <View key={p.id} style={styles.transferItem}>
              <ListRow
                title={etb(p.amountEtb)}
                subtitle={`${label(p.provider)} · ${p.referenceCode}`}
                badge={<StatusBadge status={p.status} text={payStatus(p.status)} />}
              />
              <View style={styles.transferBody}>
                <Attachment url={p.receiptImageUrl} />
                {isManager ? (
                  <>
                    <Field label={t("bdRejectReason")} value={reason} onChangeText={setReason} />
                    <View style={layout.row}>
                      <Button
                        title={t("bdMarkReceived")}
                        icon="checkmark"
                        compact
                        loading={verifyTransfer.isPending}
                        onPress={() =>
                          Alert.alert(t("bdMarkReceivedTitle"), etb(p.amountEtb), [
                            { text: t("cancel"), style: "cancel" },
                            { text: t("bdMarkReceived"), onPress: () => verifyTransfer.mutate({ paymentId: p.id, action: "approve" }) },
                          ])
                        }
                        style={layout.flex}
                      />
                      <Button
                        title={t("bdReject")}
                        disabled={!reason.trim()}
                        compact
                        variant="danger"
                        loading={verifyTransfer.isPending}
                        onPress={() => verifyTransfer.mutate({ paymentId: p.id, action: "reject" })}
                        style={layout.flex}
                      />
                    </View>
                  </>
                ) : !p.customerDisputedAt ? (
                  <>
                    <Field label={t("bdProblemReason")} value={reason} onChangeText={setReason} />
                    <Button
                      disabled={!reason.trim()}
                      title={t("bdReportProblem")}
                      compact
                      variant="secondary"
                      loading={disputeTransfer.isPending}
                      onPress={() => disputeTransfer.mutate(p.id)}
                    />
                  </>
                ) : (
                  <Badge text={t("bdSentToSupport")} tone="warning" icon="shield-outline" />
                )}
              </View>
            </View>
          ))}
        </RowGroup>
      ) : null}

      {!isManager && payOpen && checkout?.booking ? (
        <View style={work.stack}>
          <SectionTitle>{t("bdReportTransfer")}</SectionTitle>
          {accountsList.length > 0 ? (
            <RowGroup title={t("bdPayTo")}>
              {accountsList.map((a) => (
                <ListRow
                  key={a.id}
                  icon="wallet-outline"
                  title={a.accountHolderName}
                  subtitle={`${a.bankName || label(a.provider)} · ${a.accountNumber}`}
                  badge={destination === a.id ? <Badge text={t("selectedLabel")} tone="success" icon="checkmark" /> : undefined}
                  onPress={() => selectDestination(a.id)}
                />
              ))}
            </RowGroup>
          ) : (
            <Notice tone="warning">{t("bdNoAccounts")}</Notice>
          )}
          <Field
            label={t("bdAgreedPrice", { min: etb(minTotal) })}
            value={agreedTotal}
            onChangeText={setAgreedTotal}
            keyboardType="numeric"
            placeholder={String(checkout.booking.agreedTotalEtb)}
          />
          <Field
            label={t("bdAmountSent")}
            value={amountSent}
            onChangeText={setAmountSent}
            keyboardType="numeric"
            placeholder={String(checkout.booking.depositRemainingEtb || checkout.booking.agreedTotalEtb)}
          />
          <Field label={t("bdReference")} value={refCode} onChangeText={setRefCode} placeholder={t("bdReferencePlaceholder")} />
          <Button
            title={receipt.data ? t("bdRemoveReceipt") : t("bdAttachReceipt")}
            icon={receipt.data ? "close" : "image-outline"}
            variant="secondary"
            disabled={receipt.isPending}
            onPress={() => (receipt.data ? receipt.reset() : receipt.mutate())}
          />
          {receipt.data ? <Badge text={t("bdReceiptAttached")} tone="success" icon="checkmark" /> : null}
          {receipt.error ? <Notice tone="danger">{receipt.error.message}</Notice> : null}
          <Button
            disabled={Boolean(missing) || receipt.isPending}
            title={submitTransfer.isPending ? t("bdSubmitting") : t("bdSubmitTransfer")}
            loading={submitTransfer.isPending}
            onPress={() => submitTransfer.mutate()}
          />
          {missing ? <Text variant="caption">{missing}</Text> : null}
        </View>
      ) : null}

      <View style={styles.actions}>
        {isManager ? (
          <>
            {actingForVenue ? <Notice>{t("actingForVenue")}</Notice> : null}
            {b.status === "requested" ? (
              depositVerified ? (
                <Button title={t("confirmBooking")} icon="checkmark" loading={confirm.isPending} onPress={() => confirm.mutate()} />
              ) : (
                // The backend supports "confirmed, unpaid" for venues that collect payment themselves; make it deliberate.
                <Button
                  title={t("confirmWithoutDeposit")}
                  icon="checkmark"
                  variant="secondary"
                  loading={confirm.isPending}
                  onPress={() =>
                    Alert.alert(t("confirmNoDepositTitle"), t("confirmNoDepositBody"), [
                      { text: t("cancel"), style: "cancel" },
                      { text: t("confirmWithoutDeposit"), onPress: () => confirm.mutate() },
                    ])
                  }
                />
              )
            ) : null}
            {b.customer?.phone ? (
              <Button
                title={`${t("call")} ${b.customer.name}`}
                icon="call-outline"
                variant="secondary"
                onPress={() => callPhone(b.customer!.phone!, t("cannotOpen"))}
              />
            ) : null}
            {canCancel ? <Button title={t("decline")} icon="close" variant="danger" loading={cancel.isPending} onPress={askCancel} /> : null}
          </>
        ) : (
          <>
            {b.status !== "cancelled" && (checkout?.booking?.totalRemainingEtb ?? 1) > 0 ? (
              <Button
                disabled={!checkout?.booking || checkoutQ.isFetching}
                title={payOpen ? t("bdHidePayment") : t("bdPayDeposit")}
                icon="card-outline"
                onPress={() => {
                  if (!payOpen && checkout?.booking) {
                    setAgreedTotal(String(checkout.booking.agreedTotalEtb || checkout.booking.subtotalEtb || ""));
                    setAmountSent(String(checkout.booking.depositRemainingEtb || checkout.booking.totalRemainingEtb || ""));
                  }
                  setPayOpen((v) => !v);
                }}
              />
            ) : null}
            <Button title={t("messageVenue")} icon="chatbubble-outline" variant="secondary" onPress={messageVenue} />
            {canCancel ? <Button title={t("cancelBooking")} icon="close" variant="danger" loading={cancel.isPending} onPress={askCancel} /> : null}
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  image: { width: "100%", aspectRatio: 16 / 9, borderRadius: radius.lg },
  attachment: { paddingHorizontal: space.lg, paddingBottom: space.md },
  transferItem: { paddingBottom: space.md },
  transferBody: { paddingHorizontal: space.lg, gap: space.sm },
  actions: { gap: space.md },
});
