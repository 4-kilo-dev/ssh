import { useT } from "@/i18n";
import { Attachment } from "./Attachment";
import { useRouter } from "expo-router";
import { etb, humanize, type Payment } from "@/api/customer";
import { Card, Notice } from "@/ui/Layout";
import { Text } from "@/ui/Text";
import { Button } from "@/ui/Button";
import { space } from "@/theme";

export function PaymentRecord({ payment: p, link = true }: { payment: Payment; link?: boolean }) {
  const t = useT();
  const router = useRouter();
  return (
    <Card style={{ gap: space.sm }}>
      <Text variant="heading">
        {etb(p.amountEtb)} · {p.venueName || humanize(p.purpose)}
      </Text>
      <Notice
        tone={
          p.status === "succeeded" ? "success" : p.status === "pending_verification" ? "warning" : "danger"
        }
      >
        {humanize(p.status)}
      </Notice>
      <Text>
        {p.provider.toUpperCase()} · {humanize(p.settlementMode)}
      </Text>
      <Text selectable>Reference: {p.referenceCode || "Not provided"}</Text>
      <Text variant="caption">{new Date(p.createdAt).toLocaleString()}</Text>
      <Attachment url={p.receiptImageUrl} />
      {link && p.vendorInquiryId ? (
        <Button
          title={t("s_view_vendor_inquiry")}
          onPress={() =>
            router.push({ pathname: "/vendor-inquiry/[id]", params: { id: p.vendorInquiryId! } })
          }
        />
      ) : null}
      {p.receiptNote ? <Text>{p.receiptNote}</Text> : null}
      {p.rejectionReason ? <Notice tone="danger">{p.rejectionReason}</Notice> : null}
      {link && p.bookingId ? (
        <Button
          title={t("s_view_booking")}
          compact
          variant="secondary"
          onPress={() => router.push(`/booking/${p.bookingId}`)}
        />
      ) : null}
    </Card>
  );
}
