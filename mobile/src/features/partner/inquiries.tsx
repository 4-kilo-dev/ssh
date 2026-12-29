import { useT } from "@/i18n";
import { useState } from "react";
import { Alert, View } from "react-native";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { partnerApi, type PartnerInquiry } from "@/api/partner";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Notice, layout } from "@/ui/Layout";
import { useErrorMessage } from "@/ui/States";
import { DetailHeader, FilterTabs, KeyValue, ListRow, Paragraph, RowGroup, SectionTitle, StatusBadge, label, work } from "@/ui/Work";
import { callPhone } from "@/utils/links";
import { formatPhone } from "@/utils/phone";

type Filter = "all" | PartnerInquiry["status"];

export const inquiryKey = (accountId: string | undefined, vendorId?: string) => ["partnerInquiries", accountId, vendorId];

export function usePartnerInquiries(vendorId?: string) {
  const { account } = useAuth();
  return useQuery({ queryKey: inquiryKey(account?.id, vendorId), queryFn: () => partnerApi.inquiries(vendorId), enabled: Boolean(account) });
}

const eventText = (i: PartnerInquiry) => (i.eventDate ? `Event ${new Date(i.eventDate).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}` : "No event date yet");
const received = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** Inquiry list with status filters. New ones come first by default. */
export function InquiriesList({ vendorId, showVendor }: { vendorId?: string; showVendor?: boolean }) {
  const t = useT();
  const router = useRouter();
  const query = usePartnerInquiries(vendorId);
  const [filter, setFilter] = useState<Filter>("new");
  const data = query.data ?? [];
  const count = (s: PartnerInquiry["status"]) => data.filter((i) => i.status === s).length;
  const visible = data.filter((i) => filter === "all" || i.status === filter);

  return (
    <View style={work.stack}>
      <FilterTabs<Filter>
        value={filter}
        onChange={setFilter}
        options={[
          { key: "new", label: t("seg_new"), count: count("new") },
          { key: "responded", label: t("v_responded"), count: count("responded") },
          { key: "confirmed", label: t("booked"), count: count("confirmed") },
          { key: "declined", label: t("v_declined"), count: count("declined") },
          { key: "all", label: t("allCategories"), count: data.length },
        ]}
      />
      <RowGroup>
        {visible.length ? (
          visible.map((i) => (
            <ListRow
              key={i.id}
              title={i.customerName}
              subtitle={i.detail}
              badge={<StatusBadge status={i.status} text={i.status === "responded" ? "Replied" : i.status === "confirmed" ? "Booked" : undefined} />}
              meta={[eventText(i), showVendor ? i.vendorName : received(i.createdAt)].join(" · ")}
              onPress={() => router.push({ pathname: "/inquiry/[id]", params: { id: i.id, vendorId: vendorId ?? "" } })}
            />
          ))
        ) : (
          <ListRow
            icon="chatbubbles-outline"
            title={filter === "new" ? "No new inquiries" : "Nothing here"}
            subtitle={filter === "new" ? "When a customer contacts you, it shows up here." : undefined}
          />
        )}
      </RowGroup>
    </View>
  );
}

/** One inquiry: what the customer asked, then a reply box with the next steps. */
export function InquiryDetail({ item }: { item: PartnerInquiry }) {
  const t = useT();
  const { account } = useAuth();
  const router = useRouter();
  const client = useQueryClient();
  const errorMessage = useErrorMessage();
  const [response, setResponse] = useState(item.response ?? "");
  const [validation, setValidation] = useState<string | null>(null);
  const canRespond = account?.role === "vendor" || account?.role === "super_admin" || account?.role === "ops_admin";
  const update = useMutation({
    mutationFn: (status: Exclude<PartnerInquiry["status"], "new">) => partnerApi.respond(item.id, status, response.trim()),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["partnerInquiries"] }),
        client.invalidateQueries({ queryKey: ["vendorKpis"] }),
        client.invalidateQueries({ queryKey: ["customerVendorInquiries"] }),
      ]);
    },
  });
  const send = (status: Exclude<PartnerInquiry["status"], "new">) => {
    if (status !== "declined" && !response.trim()) {
      setValidation(t("s_write_a_reply_first"));
      return;
    }
    setValidation(null);
    if (status === "declined") {
      Alert.alert(t("s_decline_this_inquiry"), t("s_the_customer_will_be_told_you_can_t"), [
        { text: t("keepBooking"), style: "cancel" },
        { text: t("decline"), style: "destructive", onPress: () => update.mutate(status) },
      ]);
    } else {
      update.mutate(status);
    }
  };

  return (
    <>
      <DetailHeader
        title={item.customerName}
        subtitle={`${eventText(item)} · ${item.vendorName}`}
        badges={<StatusBadge status={item.status} text={item.status === "responded" ? "Replied" : item.status === "confirmed" ? "Booked" : undefined} />}
      />
      <RowGroup title={t("s_their_message")}>
        <Paragraph>{item.detail}</Paragraph>
      </RowGroup>
      <RowGroup title={t("details")}>
        <KeyValue label={t("s_received")} value={received(item.createdAt)} />
        <KeyValue label={t("status")} value={label(item.status === "responded" ? "replied" : item.status === "confirmed" ? "booked" : item.status)} />
        {item.customerPhone ? <KeyValue label={t("s_phone")} value={formatPhone(item.customerPhone)} /> : null}
      </RowGroup>
      <Button
        title={t("s_open_conversation")}
        icon="chatbubbles-outline"
        onPress={() => router.push({ pathname: "/vendor-inquiry/[id]", params: { id: item.id } })}
      />
      {item.customerPhone ? (
        <Button title={`Call ${item.customerName.split(" ")[0]}`} icon="call-outline" variant="secondary" onPress={() => callPhone(item.customerPhone!, "Could not open the phone app.")} />
      ) : null}
      {item.response ? (
        <RowGroup title={t("s_your_last_reply")}>
          <Paragraph>{item.response}</Paragraph>
        </RowGroup>
      ) : null}

      {canRespond ? (
        <View style={work.stack}>
          <SectionTitle>{item.response ? "Update" : "Reply"}</SectionTitle>
          <Field label={t("s_your_reply")} value={response} onChangeText={setResponse} multiline maxLength={4000} placeholder={t("s_prices_availability_next_steps")} />
          {validation || update.isError ? <Notice tone="danger">{validation ?? errorMessage(update.error)}</Notice> : null}
          {update.isSuccess ? <Notice tone="success">{t("s_sent_the_customer_has_been_notified")}</Notice> : null}
          <Button title={t("s_send_reply")} icon="send" loading={update.isPending && update.variables === "responded"} disabled={update.isPending} onPress={() => send("responded")} />
          <View style={layout.row}>
            <Button title={t("s_mark_as_booked")} icon="checkmark" compact variant="secondary" style={layout.flex} disabled={update.isPending} onPress={() => send("confirmed")} />
            <Button title={t("decline")} compact variant="danger" style={layout.flex} disabled={update.isPending} onPress={() => send("declined")} />
          </View>
        </View>
      ) : null}
    </>
  );
}
