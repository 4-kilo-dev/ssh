import { useT } from "@/i18n";
import { useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { customerApi } from "@/api/customer";
import { useVendor } from "@/api/queries";
import { CustomerPage } from "@/features/CustomerPage";
import { Field } from "@/ui/Field";
import { Notice } from "@/ui/Layout";
import { Text } from "@/ui/Text";
import { Button } from "@/ui/Button";
import { ErrorView, LoadingView, useErrorMessage } from "@/ui/States";
import { todayAddis } from "@/utils/time";

export default function NewVendorInquiry() {
  const t = useT();
  const { vendorId } = useLocalSearchParams<{ vendorId: string }>();
  const router = useRouter();
  const client = useQueryClient();
  const q = useVendor(vendorId);
  const [date, setDate] = useState("");
  const [detail, setDetail] = useState("");
  const [validation, setValidation] = useState("");
  const errorMessage = useErrorMessage();
  const mutation = useMutation({ mutationFn: customerApi.inquire, onSuccess: (inquiry) => {
    client.invalidateQueries({ queryKey: ["vendorInquiries"] });
    client.invalidateQueries({ queryKey: ["myEvent"] });
    router.replace({ pathname: "/vendor-inquiry/[id]", params: { id: inquiry.id, created: "1" } });
  } });
  const send = () => {
    setValidation("");
    if (!detail.trim()) return setValidation(t("s_tell_the_vendor_what_you_need_for_yo"));
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date || date < todayAddis())) return setValidation(t("s_enter_a_valid_event_date_today_or_la"));
    mutation.mutate({ vendorId, eventDate: date || undefined, detail: detail.trim() });
  };
  return <CustomerPage title={t("s_contact_vendor")}>
    {q.isPending ? <LoadingView /> : q.isError ? <ErrorView error={q.error} onRetry={q.refetch} /> : <>
      <Text variant="title">{q.data?.name}</Text><Text>{t("s_share_your_event_date_guest_count_an")}</Text>
      <Field label={t("s_event_date_optional")} value={date} onChangeText={setDate} placeholder={t("s_yyyy_mm_dd")} keyboardType="numbers-and-punctuation" maxLength={10} />
      <Field label={t("s_inquiry_details")} value={detail} onChangeText={setDetail} multiline maxLength={4000} placeholder={t("s_tell_us_about_your_gathering")} />
      {validation || mutation.isError ? <Notice tone="danger">{validation || errorMessage(mutation.error)}</Notice> : null}
      <Button title={t("s_send_inquiry")} icon="paper-plane-outline" loading={mutation.isPending} onPress={send} />
    </>}
  </CustomerPage>;
}
