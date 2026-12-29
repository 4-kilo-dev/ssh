import { useT } from "@/i18n";
import { VendorThread } from "@/features/VendorThread";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { customerApi, humanize } from "@/api/customer";
import { useAuth } from "@/auth/AuthProvider";
import { CustomerPage } from "@/features/CustomerPage";
import { Card, Notice } from "@/ui/Layout";
import { Text } from "@/ui/Text";
import { Button } from "@/ui/Button";
import { ErrorView, LoadingView } from "@/ui/States";
import { callPhone } from "@/utils/links";

export default function VendorInquiryScreen() {
  const t = useT();
  const { id, created } = useLocalSearchParams<{ id: string; created?: string }>();
  const { account } = useAuth();
  const router = useRouter();
  const q = useQuery({
    queryKey: ["vendorInquiry", account?.id, id],
    queryFn: () => customerApi.inquiry(id),
    enabled: Boolean(account && id),
    refetchInterval: 30000,
  });
  const i = q.data;
  return (
    <CustomerPage title={t("s_inquiry_details")} refresh={q.refetch}>
      {q.isPending ? (
        <LoadingView />
      ) : q.isError || !i ? (
        <ErrorView error={q.error} onRetry={q.refetch} />
      ) : (
        <>
          {created ? (
            <Notice tone="success">{t("s_your_inquiry_was_sent_the_vendor_can")}</Notice>
          ) : null}
          <Text variant="title">{i.vendorName}</Text>
          <Text>
            {i.vendorCategory} · {i.vendorArea}
          </Text>
          <Notice tone={i.status === "declined" ? "danger" : i.status === "new" ? "info" : "success"}>
            {humanize(i.status)}
          </Notice>
          <Card>
            <Text variant="heading">{t("s_your_request")}</Text>
            {i.eventDate ? <Text>Event date: {i.eventDate}</Text> : null}
            <Text>{i.detail}</Text>
            <Text variant="caption">Sent {new Date(i.createdAt).toLocaleString()}</Text>
          </Card>
          <Card>
            <Text variant="heading">{t("s_vendor_response")}</Text>
            <Text>
              {i.response ||
                (i.status === "declined"
                  ? "The vendor declined this request."
                  : "Waiting for the vendor to reply.")}
            </Text>
          </Card>
          <VendorThread key={id} id={id} />
          <Button
            title={t("s_view_vendor")}
            variant="secondary"
            onPress={() => router.push(`/vendor/${i.vendorId}`)}
          />
          {i.vendorPhone ? (
            <Button
              title={t("s_call_vendor")}
              icon="call-outline"
              onPress={() => callPhone(i.vendorPhone!, "Unable to open the phone app.")}
            />
          ) : null}
          {i.vendorEmail ? <Text selectable>Email: {i.vendorEmail}</Text> : null}
        </>
      )}
    </CustomerPage>
  );
}
