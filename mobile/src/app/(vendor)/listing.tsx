import { View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { partnerApi } from "@/api/partner";
import { VendorCard } from "@/features/VendorCard";
import { useCurrentVendor } from "@/features/vendor/useCurrentVendor";
import { useT } from "@/i18n";
import { Notice, layout } from "@/ui/Layout";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/States";
import { ActionRow, Badge, FilterTabs, Hero, KeyValue, ListRow, RowGroup, SectionTitle, StatGrid, StatusBadge, etb, label, work } from "@/ui/Work";
import { WorkPage } from "@/ui/WorkPage";

/** Vendor home: how the business is doing and what to do next. */
export default function Business() {
  const t = useT();
  const router = useRouter();
  const { mine, vendors, vendor, select } = useCurrentVendor();
  const kpis = useQuery({ queryKey: ["vendorKpis", vendor?.id], queryFn: () => partnerApi.vendorKpis(vendor!.id), enabled: Boolean(vendor) });
  const query = { ...mine, refetch: async () => Promise.all([mine.refetch(), ...(vendor ? [kpis.refetch()] : [])]) };

  if (!mine.isPending && !mine.isError && !vendor) {
    return (
      <WorkPage title={t("s_my_business")} tab>
        <EmptyState
          icon="storefront-outline"
          title={t("s_start_your_vendor_application")}
          body={t("s_tell_customers_about_your_business_p")}
          actionLabel={t("s_apply_as_a_vendor")}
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
        ...(s.inquiries.newCount ? [{ count: s.inquiries.newCount, title: s.inquiries.newCount === 1 ? t("newInquiryOne") : t("newInquiriesCount", { n: s.inquiries.newCount }), detail: t("s_reply_quickly_to_win_the_booking"), onPress: () => router.navigate("/inquiries") }] : []),
        ...(app === "needs_changes" || app === "rejected" ? [{ count: "!", title: t("s_update_your_profile"), detail: t("s_make_the_changes_our_team_asked_for"), tone: "danger" as const, onPress: () => router.push({ pathname: "/vendor-profile", params: { vendorId: vendor!.id } }) }] : []),
        ...(s.billing.overdueStatementsEtb > 0 ? [{ count: "!", title: `${etb(s.billing.overdueStatementsEtb)} overdue`, detail: t("s_pay_your_fee_statement"), tone: "danger" as const, onPress: () => router.navigate("/billing") }] : []),
        ...(["past_due", "suspended", "onboarding_grace"].includes(s.billing.subscriptionStatus) ? [{ count: "!", title: t("s_pay_your_subscription"), detail: label(s.billing.subscriptionStatus), onPress: () => router.navigate("/billing") }] : []),
      ]
    : [];

  return (
    <WorkPage title={t("s_my_business")} tab query={query}>
      {vendors.length > 1 && vendor ? (
        <FilterTabs value={vendor.id} onChange={select} options={vendors.map((v) => ({ key: v.id, label: v.name }))} />
      ) : null}

      {vendor ? (
        <>
          <Hero title={vendor.name} subtitle={`${label(vendor.category)} · ${statusLine}`}>
            <View style={layout.wrap}>
              {live ? <Badge text={t("v_published")} tone="success" /> : <StatusBadge status={(app === "approved" ? vendor.status : app) ?? "pending"} text={app === "pending" ? "In review" : undefined} />}
              {s?.visibility.verified ? <Badge text={t("verified")} tone="success" icon="shield-checkmark" /> : null}
              {s?.visibility.boostStatus === "boosted" ? <Badge text={`Promoted · ${s.visibility.boostDaysRemaining} days left`} tone="info" icon="star" /> : null}
            </View>
          </Hero>

          {vendor.reviewNote && (app === "needs_changes" || app === "rejected") ? <Notice tone="warning">{t("fromOurTeam", { note: vendor.reviewNote })}</Notice> : null}

          {tasks.length ? (
            <RowGroup title={t("s_to_do")}>
              {tasks.map((task) => (
                <ActionRow key={task.title} {...task} />
              ))}
            </RowGroup>
          ) : null}

          {s ? (
            <View style={work.stack}>
              <SectionTitle>How you're doing</SectionTitle>
              <StatGrid
                items={[
                  { label: t("s_new_inquiries"), value: s.inquiries.newCount, hint: t("inTotal", { n: s.inquiries.totalCount }), tone: s.inquiries.newCount ? "warning" : undefined },
                  { label: t("s_booked_events"), value: s.inquiries.upcomingConfirmedCount, hint: t("s_coming_up") },
                  { label: t("s_inquiries_won"), value: `${s.inquiries.conversionRatePct}%`, hint: `${s.inquiries.confirmedCount} booked` },
                  {
                    label: t("s_directory_rank"),
                    value: s.directoryRank.overallRank ? `#${s.directoryRank.overallRank}` : "—",
                    hint: s.directoryRank.categoryRank ? `#${s.directoryRank.categoryRank} of ${s.directoryRank.totalInCategory} in ${label(vendor.category)}` : `of ${s.directoryRank.totalVendors} vendors`,
                  },
                ]}
              />
            </View>
          ) : null}

          {s ? (
            <RowGroup title={t("s_visibility_and_billing")}>
              <KeyValue label={t("verified")} value={s.visibility.verified ? "Yes" : "Not yet"} />
              <KeyValue label={t("s_promotion")} value={s.visibility.boostStatus === "boosted" ? t("daysLeft", { n: s.visibility.boostDaysRemaining }) : t("notPromoted")} />
              <KeyValue label={t("subscriptionLabel")} value={<StatusBadge status={s.billing.subscriptionStatus} />} />
              {s.billing.renewalDaysRemaining !== null ? <KeyValue label={t("s_renews_in")} value={t("daysCount", { n: s.billing.renewalDaysRemaining })} /> : null}
              <KeyValue label={t("s_fees_owed")} value={etb(s.billing.openStatementsEtb)} />
            </RowGroup>
          ) : kpis.isError ? (
            <Button title={t("s_couldn_t_load_your_numbers_try_again")} variant="secondary" onPress={() => void kpis.refetch()} />
          ) : null}

          <RowGroup title={t("manageTitle")}>
            <ListRow icon="create-outline" title={t("s_edit_business_profile")} subtitle={t("s_services_prices_photos_and_contact")} onPress={() => router.push({ pathname: "/vendor-profile", params: { vendorId: vendor.id } })} />
            {live ? <ListRow icon="eye-outline" title={t("s_see_your_public_page")} subtitle={t("s_what_customers_see")} onPress={() => router.push(`/vendor/${vendor.id}`)} /> : null}
            <ListRow
              icon="help-circle-outline"
              title={t("customerQuestions")}
              subtitle={t("customerQuestionsHint")}
              onPress={() => router.push({ pathname: "/faq", params: { kind: "vendor", id: vendor.id } })}
            />
            <ListRow icon="star-outline" title={t("s_promote_your_listing")} subtitle={t("s_show_up_first_in_search")} onPress={() => router.navigate("/billing")} />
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
