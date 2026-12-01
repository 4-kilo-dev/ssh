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
    if (!detail.trim()) return setValidation("Tell the vendor what you need for your event.");
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date || date < todayAddis())) return setValidation("Enter a valid event date today or later, in YYYY-MM-DD format.");
    mutation.mutate({ vendorId, eventDate: date || undefined, detail: detail.trim() });
  };
  return <CustomerPage title="Contact vendor">
    {q.isPending ? <LoadingView /> : q.isError ? <ErrorView error={q.error} onRetry={q.refetch} /> : <>
      <Text variant="title">{q.data?.name}</Text><Text>Share your event date, guest count and the services you need. The vendor will reply through your account.</Text>
      <Field label="Event date (optional)" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" maxLength={10} />
      <Field label="Inquiry details" value={detail} onChangeText={setDetail} multiline maxLength={4000} placeholder="Tell us about your gathering…" />
      {validation || mutation.isError ? <Notice tone="danger">{validation || errorMessage(mutation.error)}</Notice> : null}
      <Button title="Send inquiry" icon="paper-plane-outline" loading={mutation.isPending} onPress={send} />
    </>}
  </CustomerPage>;
}
