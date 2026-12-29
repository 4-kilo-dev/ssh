import { View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { partnerApi } from "@/api/partner";
import { Questions } from "@/features/Questions";
import { VendorCard } from "@/features/VendorCard";
import { useCurrentVendor } from "@/features/vendor/useCurrentVendor";
import { Notice, layout } from "@/ui/Layout";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/States";
import { ActionRow, Badge, FilterTabs, Hero, KeyValue, ListRow, RowGroup, SectionTitle, StatGrid, StatusBadge, etb, label, plural, work } from "@/ui/Work";
import { WorkPage } from "@/ui/WorkPage";

/** Vendor home: how the business is doing and what to do next. */
export default function Business() {
  const router = useRouter();
  const { mine, vendors, vendor, select } = useCurrentVendor();
  const kpis = useQuery({ queryKey: ["vendorKpis", vendor?.id], queryFn: () => partnerApi.vendorKpis(vendor!.id), enabled: Boolean(vendor) });
  const query = { ...mine, refetch: async () => Promise.all([mine.refetch(), ...(vendor ? [kpis.refetch()] : [])]) };

  if (!mine.isPending && !mine.isError && !vendor) {
    return (
      <WorkPage title="My business" tab>
        <EmptyState
          icon="storefront-outline"
          title="Start your vendor application"
          body="Tell customers about your business, prices, services and past work. Our team reviews applications before they appear."
          actionLabel="Apply as a vendor"
          onAction={() => router.push("/vendor-apply")}
        />
      </WorkPage>
    );
  }

  const s = kpis.data;
  const app = vendor?.applicationStatus;
  const live = app === "approved" && vendor?.status === "active";
  const statusLine =
    app === "approved" ? (vendor?.status === "suspended" ? "Your listing is paused by our team" : "Live in the vendor directory")
    : app === "needs_changes" ? "Our team asked for a few changes"
    : app === "rejected" ? "Your application was not approved"
    : "Your application is being reviewed";

  const tasks = s
    ? [
        ...(s.inquiries.newCount ? [{ count: s.inquiries.newCount, title: plural(s.inquiries.newCount, "new inquiry", "new inquiries"), detail: "Reply quickly to win the booking", onPress: () => router.navigate("/inquiries") }] : []),
        ...(app === "needs_changes" || app === "rejected" ? [{ count: "!", title: "Update your profile", detail: "Make the changes our team asked for", tone: "danger" as const, onPress: () => router.push({ pathname: "/vendor-profile", params: { vendorId: vendor!.id } }) }] : []),
        ...(s.billing.overdueStatementsEtb > 0 ? [{ count: "!", title: `${etb(s.billing.overdueStatementsEtb)} overdue`, detail: "Pay your fee statement", tone: "danger" as const, onPress: () => router.navigate("/billing") }] : []),
        ...(["past_due", "suspended", "onboarding_grace"].includes(s.billing.subscriptionStatus) ? [{ count: "!", title: "Pay your subscription", detail: label(s.billing.subscriptionStatus), onPress: () => router.navigate("/billing") }] : []),
      ]
    : [];

  return (
    <WorkPage title="My business" tab query={query}>
      {vendors.length > 1 && vendor ? (
        <FilterTabs value={vendor.id} onChange={select} options={vendors.map((v) => ({ key: v.id, label: v.name }))} />
      ) : null}

      {vendor ? (
        <>
          <Hero eyebrow={label(vendor.category)} title={vendor.name} subtitle={statusLine}>
            <View style={layout.wrap}>
              {live ? <Badge text="Live" tone="success" /> : <StatusBadge status={(app === "approved" ? vendor.status : app) ?? "pending"} text={app === "pending" ? "In review" : undefined} />}
              {s?.visibility.verified ? <Badge text="Verified" tone="success" icon="shield-checkmark" /> : null}
              {s?.visibility.boostStatus === "boosted" ? <Badge text={`Promoted · ${s.visibility.boostDaysRemaining} days left`} tone="info" icon="star" /> : null}
            </View>
          </Hero>

          {vendor.reviewNote && (app === "needs_changes" || app === "rejected") ? <Notice tone="warning">{`From our team: ${vendor.reviewNote}`}</Notice> : null}

          {tasks.length ? (
            <RowGroup title="To do">
              {tasks.map((t) => (
                <ActionRow key={t.title} {...t} />
              ))}
            </RowGroup>
          ) : null}

          {s ? (
            <View style={work.stack}>
              <SectionTitle>How you're doing</SectionTitle>
              <StatGrid
                items={[
                  { label: "New inquiries", value: s.inquiries.newCount, hint: `${s.inquiries.totalCount} in total`, tone: s.inquiries.newCount ? "warning" : undefined },
                  { label: "Booked events", value: s.inquiries.upcomingConfirmedCount, hint: "Coming up" },
                  { label: "Inquiries won", value: `${s.inquiries.conversionRatePct}%`, hint: `${s.inquiries.confirmedCount} booked` },
                  {
                    label: "Directory rank",
                    value: s.directoryRank.overallRank ? `#${s.directoryRank.overallRank}` : "—",
                    hint: s.directoryRank.categoryRank ? `#${s.directoryRank.categoryRank} of ${s.directoryRank.totalInCategory} in ${label(vendor.category)}` : `of ${s.directoryRank.totalVendors} vendors`,
                  },
                ]}
              />
            </View>
          ) : null}

          {s ? (
            <RowGroup title="Visibility and billing">
              <KeyValue label="Verified" value={s.visibility.verified ? "Yes" : "Not yet"} />
              <KeyValue label="Promotion" value={s.visibility.boostStatus === "boosted" ? `${s.visibility.boostDaysRemaining} days left` : "Not promoted"} />
              <KeyValue label="Subscription" value={<StatusBadge status={s.billing.subscriptionStatus} />} />
              {s.billing.renewalDaysRemaining !== null ? <KeyValue label="Renews in" value={plural(s.billing.renewalDaysRemaining, "day")} /> : null}
              <KeyValue label="Fees owed" value={etb(s.billing.openStatementsEtb)} />
            </RowGroup>
          ) : kpis.isError ? (
            <Button title="Couldn't load your numbers. Try again" variant="secondary" onPress={() => void kpis.refetch()} />
          ) : null}

          <Questions key={vendor.id} kind="vendor" id={vendor.id} manage />

          <RowGroup title="Manage">
            <ListRow icon="create-outline" title="Edit business profile" subtitle="Services, prices, photos and contact" onPress={() => router.push({ pathname: "/vendor-profile", params: { vendorId: vendor.id } })} />
            {live ? <ListRow icon="eye-outline" title="See your public page" subtitle="What customers see" onPress={() => router.push(`/vendor/${vendor.id}`)} /> : null}
            <ListRow icon="star-outline" title="Promote your listing" subtitle="Show up first in search" onPress={() => router.navigate("/billing")} />
          </RowGroup>

          <View style={work.stack}>
            <SectionTitle>In the directory</SectionTitle>
            <VendorCard vendor={vendor} />
          </View>
        </>
      ) : null}
    </WorkPage>
  );
}
