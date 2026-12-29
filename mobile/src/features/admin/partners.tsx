import { useT } from "@/i18n";
import { useState } from "react";
import { View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { adminApi, type AdminVendor, type AdminVenue, type ListingStatus, type ManagementMode, type PayoutAccount, type SettlementMode } from "@/api/admin";
import { AdminPage, Choices, ReasonAction, adminKeys, human, useAdminAction, useSuperAdmin } from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Notice, layout } from "@/ui/Layout";
import { Badge, DetailHeader, FilterTabs, KeyValue, ListRow, Paragraph, RowGroup, SearchBar, SectionTitle, StatusBadge, etb, work } from "@/ui/Work";
import { formatPhone } from "@/utils/phone";
import { match, useAdminVendors, useAdminVenues, useOpenDetail } from "./data";
import { NothingHere } from "./money";

const MODE_NAME: Record<ManagementMode, string> = {
  concierge_managed: "Concierge managed",
  co_managed: "Co-managed",
  self_managed: "Self managed",
};

export type PartnerView = "venues" | "vendors";
type VenueFilter = "all" | ListingStatus;
type VendorFilter = "all" | AdminVendor["applicationStatus"];
// Owned by the detail screen so the outcome notice survives the refresh after an action.
type Action = ReturnType<typeof useAdminAction>;

const trustBadges = (p: { verified: boolean; boostStatus: string }) => (
  <>
    {p.verified ? <Badge text="Verified" tone="success" icon="shield-checkmark" /> : null}
    {p.boostStatus === "boosted" ? <Badge text="Boosted" tone="info" icon="star" /> : null}
  </>
);

/** Venues and vendors in one place, with status filters and search. */
export function PartnersList({ initialView = "venues", initialFilter }: { initialView?: PartnerView; initialFilter?: string }) {
  const t = useT();
  const venues = useAdminVenues();
  const vendors = useAdminVendors();
  const open = useOpenDetail();
  const [view, setView] = useState<PartnerView>(initialView);
  const [venueFilter, setVenueFilter] = useState<VenueFilter>(initialView === "venues" ? ((initialFilter as VenueFilter) ?? "all") : "all");
  const [vendorFilter, setVendorFilter] = useState<VendorFilter>(initialView === "vendors" ? ((initialFilter as VendorFilter) ?? "all") : "all");
  const [search, setSearch] = useState("");

  const venueData = venues.data ?? [];
  const vendorData = vendors.data ?? [];
  const venueCount = (s: ListingStatus) => venueData.filter((v) => v.listingStatus === s).length;
  const vendorCount = (s: AdminVendor["applicationStatus"]) => vendorData.filter((v) => v.applicationStatus === s).length;
  const shownVenues = venueData.filter((v) => (venueFilter === "all" || v.listingStatus === venueFilter) && match(search, v.name, v.area));
  const shownVendors = vendorData.filter((v) => (vendorFilter === "all" || v.applicationStatus === vendorFilter) && match(search, v.name, v.area, v.category));

  return (
    <View style={work.stack}>
      <FilterTabs<PartnerView>
        value={view}
        onChange={setView}
        options={[
          { key: "venues", label: t("s_venues"), count: venueData.length },
          { key: "vendors", label: t("tabVendors"), count: vendorData.length },
        ]}
      />
      <SearchBar value={search} onChange={setSearch} placeholder={view === "venues" ? "Venue name or area" : "Vendor name, category or area"} />
      {view === "venues" ? (
        <>
          <FilterTabs<VenueFilter>
            value={venueFilter}
            onChange={setVenueFilter}
            options={[
              { key: "all", label: t("allCategories") },
              { key: "published", label: t("v_published"), count: venueCount("published") },
              { key: "draft", label: t("v_draft"), count: venueCount("draft") },
              { key: "archived", label: t("v_archived"), count: venueCount("archived") },
            ]}
          />
          {venues.isPending ? null : shownVenues.length ? (
            <RowGroup>
              {shownVenues.map((v) => (
                <ListRow
                  key={v.id}
                  title={v.name}
                  subtitle={`${v.area} · ${MODE_NAME[v.managementMode]}`}
                  badge={
                    <>
                      <StatusBadge status={v.listingStatus} text={v.listingStatus === "published" ? "Live" : undefined} />
                      {trustBadges(v)}
                    </>
                  }
                  onPress={() => open("venue", v.id)}
                />
              ))}
            </RowGroup>
          ) : (
            <NothingHere text={t("s_no_matching_venues")} />
          )}
        </>
      ) : (
        <>
          <FilterTabs<VendorFilter>
            value={vendorFilter}
            onChange={setVendorFilter}
            options={[
              { key: "all", label: t("allCategories") },
              { key: "pending", label: t("s_to_review"), count: vendorCount("pending") },
              { key: "needs_changes", label: t("s_needs_changes"), count: vendorCount("needs_changes") },
              { key: "approved", label: t("v_approved"), count: vendorCount("approved") },
              { key: "rejected", label: t("pstatus_rejected"), count: vendorCount("rejected") },
            ]}
          />
          {vendors.isPending ? null : shownVendors.length ? (
            <RowGroup>
              {shownVendors.map((v) => (
                <ListRow
                  key={v.id}
                  title={v.name}
                  subtitle={[human(v.category), v.area].filter(Boolean).join(" · ")}
                  badge={
                    <>
                      {v.applicationStatus === "approved" ? (
                        <StatusBadge status={v.status} text={v.status === "active" ? "Live" : undefined} />
                      ) : (
                        <StatusBadge status={v.applicationStatus} text={v.applicationStatus === "pending" ? "To review" : undefined} />
                      )}
                      {trustBadges(v)}
                    </>
                  }
                  onPress={() => open("vendor", v.id)}
                />
              ))}
            </RowGroup>
          ) : (
            <NothingHere text={t("s_no_matching_vendors")} />
          )}
        </>
      )}
    </View>
  );
}

/* ---------------- Venue detail ---------------- */

export function VenueDetail({ id }: { id: string }) {
  const t = useT();
  const list = useAdminVenues();
  const venue = list.data?.find((v) => v.id === id);
  const router = useRouter();
  const superAdmin = useSuperAdmin();
  const canEdit = Boolean(venue && (superAdmin || venue.managementMode !== "self_managed"));
  const action = useAdminAction();
  return (
    <AdminPage
      title={t("pt_venue")}
      query={list}
      footer={
        venue && canEdit ? (
          <Button
            title={t("s_open_venue_workspace")}
            icon="business-outline"
            style={layout.flex}
            onPress={() => router.push(`/venue-business?venueId=${encodeURIComponent(venue.id)}` as Href)}
          />
        ) : undefined
      }
    >
      {!venue ? <Notice tone="warning">{t("s_this_venue_is_no_longer_in_the_list")}</Notice> : <VenueBody key={`${venue.id}:${venue.listingStatus}:${venue.managementMode}:${venue.verified}:${venue.boostStatus}`} venue={venue} canEdit={canEdit} action={action} />}
    </AdminPage>
  );
}

function VenueBody({ venue, canEdit, action }: { venue: AdminVenue; canEdit: boolean; action: Action }) {
  const t = useT();
  const superAdmin = useSuperAdmin();
  const [mode, setMode] = useState(venue.managementMode);
  const [listing, setListing] = useState(venue.listingStatus);
  const [settlement, setSettlement] = useState<SettlementMode | "default">(venue.settlementMode ?? "default");
  const [commission, setCommission] = useState<"default" | "percentage" | "fixed">(venue.commissionTypeOverride ?? "default");
  const [value, setValue] = useState(venue.commissionValueOverride?.toString() ?? "");
  const [duration, setDuration] = useState("30");
  const accounts = useQuery({ queryKey: adminKeys("payout-accounts", venue.id), queryFn: () => adminApi.payoutAccounts(venue.id), enabled: canEdit });
  const commissionValid = value.trim() === "" || (Number.isInteger(Number(value)) && Number(value) >= 0 && (commission !== "percentage" || Number(value) <= 100));
  const durationValid = Number.isInteger(Number(duration)) && Number(duration) > 0;

  return (
    <>
      <DetailHeader
        title={venue.name}
        subtitle={`${venue.area} · ${venue.type}`}
        badges={
          <>
            <StatusBadge status={venue.listingStatus} text={venue.listingStatus === "published" ? "Live" : undefined} />
            {trustBadges(venue)}
          </>
        }
      />
      {action.feedback}
      <RowGroup title={t("s_pricing")}>
        <KeyValue label={t("s_starting_price")} value={etb(venue.startingPriceEtb)} />
        <KeyValue label={t("s_deposit")} value={venue.depositType === "percentage" ? `${venue.depositValue}%` : etb(venue.depositValue)} />
        <KeyValue label={t("s_management")} value={MODE_NAME[venue.managementMode]} />
      </RowGroup>

      {canEdit ? (
        <>
          <View style={work.stack}>
            <SectionTitle>Listing</SectionTitle>
            <Choices label={t("s_management")} value={mode} values={["concierge_managed", "co_managed", "self_managed"] as const} onChange={setMode} format={(m) => MODE_NAME[m]} />
            <Choices label={t("s_visibility")} value={listing} values={["draft", "published", "archived"] as const} onChange={setListing} format={(s) => (s === "published" ? "Live" : human(s))} />
            <Button
              title={t("s_save_listing")}
              variant="secondary"
              disabled={action.busy || (mode === venue.managementMode && listing === venue.listingStatus)}
              onPress={() =>
                action.confirm("Update venue listing?", `${venue.name} → ${human(listing)}, ${MODE_NAME[mode]}. The server checks the venue is ready to publish.`, () =>
                  adminApi.updateVenue(venue.id, { managementMode: mode, listingStatus: listing })
                )
              }
            />
          </View>

          <View style={work.stack}>
            <SectionTitle>Settlement</SectionTitle>
            <Choices label={t("s_who_collects_payments")} value={settlement} values={["default", "platform_collected", "direct_to_venue", "gateway_split"] as const} onChange={setSettlement} format={(s) => (s === "default" ? "Platform default" : human(s))} />
            <Choices label={t("opsCommission")} value={commission} values={["default", "percentage", "fixed"] as const} onChange={setCommission} format={(s) => (s === "default" ? "Platform default" : human(s))} />
            <Field
              label={commission === "fixed" ? "Commission (ETB)" : "Commission (%)"}
              value={value}
              onChangeText={setValue}
              keyboardType="number-pad"
              hint={t("s_leave_empty_to_use_the_platform_defa")}
              error={commissionValid ? null : "Enter a whole number (0–100 for a percentage)"}
            />
            <Button
              title={t("s_save_settlement")}
              variant="secondary"
              disabled={action.busy || !commissionValid}
              onPress={() =>
                action.confirm("Update venue settlement?", t("settlementConfirmBody", { name: venue.name }), () =>
                  adminApi.updateVenue(venue.id, {
                    settlementMode: settlement === "default" ? null : settlement,
                    commissionTypeOverride: commission === "default" ? null : commission,
                    commissionValueOverride: value.trim() ? Number(value) : null,
                  })
                )
              }
            />
          </View>

          <View style={work.stack}>
            <SectionTitle>Payout accounts</SectionTitle>
            {accounts.isPending ? (
              <NothingHere text={t("s_loading_payout_accounts")} />
            ) : accounts.isError ? (
              <Button title={t("s_retry_payout_accounts")} variant="secondary" onPress={() => void accounts.refetch()} />
            ) : accounts.data?.length ? (
              accounts.data.map((item) => <PayoutAccountReview key={`${item.id}:${item.verified}`} venueId={venue.id} item={item} action={action} />)
            ) : (
              <Notice>{t("s_no_payout_accounts_yet_the_venue_own")}</Notice>
            )}
          </View>
        </>
      ) : (
        <Notice>{t("s_this_self_managed_venue_is_handled_b")}</Notice>
      )}

      {superAdmin ? (
        <View style={work.stack}>
          <SectionTitle>Trust and placement</SectionTitle>
          <Button
            title={venue.verified ? "Remove verified badge" : "Give verified badge"}
            icon="shield-checkmark-outline"
            variant="secondary"
            disabled={action.busy}
            onPress={() =>
              action.confirm(
                venue.verified ? "Remove verified badge?" : "Give verified badge?",
                t(venue.verified ? "unverifyBody" : "verifyBody", { name: venue.name }),
                () => adminApi.verifyPartner("venues", venue.id, !venue.verified)
              )
            }
          />
          {venue.boostStatus !== "boosted" ? (
            <Field label={t("s_boost_length_days")} value={duration} onChangeText={setDuration} keyboardType="number-pad" />
          ) : null}
          <Button
            title={venue.boostStatus === "boosted" ? "Remove boost" : "Boost venue"}
            icon="star-outline"
            variant="secondary"
            disabled={action.busy || (venue.boostStatus !== "boosted" && !durationValid)}
            onPress={() =>
              action.confirm(
                venue.boostStatus === "boosted" ? "Remove boost?" : "Boost venue?",
                venue.boostStatus === "boosted" ? t("unboostBody", { name: venue.name }) : t("boostBody", { name: venue.name, days: duration }),
                () => adminApi.boostPartner("venues", venue.id, venue.boostStatus !== "boosted", Number(duration))
              )
            }
          />
        </View>
      ) : null}
    </>
  );
}

function PayoutAccountReview({ venueId, item, action }: { venueId: string; item: PayoutAccount; action: Action }) {
  const t = useT();
  const [provider, setProvider] = useState(item.gatewayProvider ?? "");
  const [subaccount, setSubaccount] = useState(item.gatewaySubaccountId ?? "");
  const [editing, setEditing] = useState(false);
  return (
    <View style={work.stack}>
      <RowGroup>
        <ListRow
          icon="wallet-outline"
          title={item.accountHolderName}
          subtitle={`${human(item.provider)} · ${item.accountNumber}`}
          badge={<Badge text={item.verified ? "Verified" : "Not verified"} tone={item.verified ? "success" : "warning"} />}
        />
      </RowGroup>
      <View style={layout.row}>
        <Button
          title={item.verified ? "Unverify" : "Verify account"}
          compact
          variant={item.verified ? "secondary" : "primary"}
          style={layout.flex}
          disabled={action.busy}
          onPress={() =>
            action.confirm(
              item.verified ? "Remove verification?" : "Verify payout account?",
              item.verified ? "Remove this account's verified status." : "Confirm you checked the account holder and number with the venue.",
              () => adminApi.updatePayoutAccount(venueId, item.id, { verified: !item.verified })
            )
          }
        />
        <Button title={t("s_gateway_mapping")} compact variant="secondary" style={layout.flex} onPress={() => setEditing(!editing)} />
      </View>
      {editing ? (
        <>
          <Field label={t("s_gateway_provider")} value={provider} onChangeText={setProvider} autoCapitalize="none" />
          <Field label={t("s_gateway_subaccount_id")} value={subaccount} onChangeText={setSubaccount} autoCapitalize="none" hint={t("s_fill_both_or_leave_both_empty")} />
          <Button
            title={t("s_save_gateway_mapping")}
            variant="secondary"
            disabled={action.busy || Boolean(provider.trim()) !== Boolean(subaccount.trim())}
            onPress={() =>
              action.confirm("Update gateway mapping?", "Use only the provider and subaccount the payment gateway issued for this venue.", () =>
                adminApi.updatePayoutAccount(venueId, item.id, { gatewayProvider: provider.trim() || null, gatewaySubaccountId: subaccount.trim() || null })
              )
            }
          />
        </>
      ) : null}
    </View>
  );
}

/* ---------------- Vendor detail ---------------- */

export function VendorDetail({ id }: { id: string }) {
  const t = useT();
  const list = useAdminVendors();
  const vendor = list.data?.find((v) => v.id === id);
  const action = useAdminAction();
  return (
    <AdminPage title={t("role_vendor")} query={list}>
      {!vendor ? (
        <Notice tone="warning">{t("s_this_vendor_is_no_longer_in_the_list")}</Notice>
      ) : (
        <VendorBody key={`${vendor.id}:${vendor.status}:${vendor.applicationStatus}:${vendor.verified}:${vendor.boostStatus}`} vendor={vendor} action={action} />
      )}
    </AdminPage>
  );
}

function VendorBody({ vendor, action }: { vendor: AdminVendor; action: Action }) {
  const t = useT();
  const superAdmin = useSuperAdmin();
  const [duration, setDuration] = useState("30");
  const review = (status: AdminVendor["applicationStatus"], note: string) =>
    action.confirm(
      status === "approved" ? "Approve application?" : status === "rejected" ? "Reject application?" : "Ask for changes?",
      `${vendor.name} → ${human(status)}.${note ? `\n\n“${note}”` : ""}`,
      () => adminApi.updateVendor(vendor.id, { applicationStatus: status, reviewNote: note, ...(status === "approved" ? { status: "active" as const } : {}) })
    );
  const durationValid = Number.isInteger(Number(duration)) && Number(duration) > 0;

  return (
    <>
      <DetailHeader
        title={vendor.name}
        subtitle={[human(vendor.category), vendor.area].filter(Boolean).join(" · ")}
        badges={
          <>
            <StatusBadge status={vendor.applicationStatus} text={vendor.applicationStatus === "pending" ? "To review" : undefined} />
            {vendor.applicationStatus === "approved" ? <StatusBadge status={vendor.status} text={vendor.status === "active" ? "Live" : undefined} /> : null}
            {trustBadges(vendor)}
          </>
        }
      />
      {action.feedback}
      {vendor.reviewNote ? <Notice tone="warning">{t("lastReviewNote", { note: vendor.reviewNote })}</Notice> : null}
      <RowGroup title={t("s_business")}>
        <KeyValue label={t("s_starting_price")} value={vendor.startingPriceEtb == null ? "Not given" : etb(vendor.startingPriceEtb)} />
        <KeyValue label={t("s_phone")} value={vendor.phone ? formatPhone(vendor.phone) : "—"} />
        <KeyValue label={t("s_email")} value={vendor.email ?? "—"} />
      </RowGroup>
      {vendor.description ? (
        <RowGroup title={t("about")}>
          <Paragraph>{vendor.description}</Paragraph>
        </RowGroup>
      ) : null}
      {vendor.services.length ? (
        <RowGroup title={t("s_services")}>
          {vendor.services.map((s) => (
            <ListRow key={s} icon="checkmark" title={s} />
          ))}
        </RowGroup>
      ) : null}

      <View style={work.stack}>
        <SectionTitle>Application</SectionTitle>
        {vendor.applicationStatus !== "approved" ? (
          <Button title={t("s_approve_application")} icon="checkmark" disabled={action.busy} onPress={() => review("approved", vendor.reviewNote ?? "")} />
        ) : null}
        <ReasonAction title={t("s_ask_for_changes")} fieldLabel={t("s_what_should_the_vendor_change")} busy={action.busy} initial={vendor.reviewNote ?? ""} onSubmit={(note) => review("needs_changes", note)} />
        {vendor.applicationStatus !== "rejected" ? (
          <ReasonAction title={t("s_reject_application")} fieldLabel={t("s_reason_sent_to_the_vendor")} danger busy={action.busy} onSubmit={(note) => review("rejected", note)} />
        ) : null}
        {vendor.applicationStatus === "approved" ? (
          <Button
            title={vendor.status === "suspended" ? "Reactivate listing" : "Suspend listing"}
            variant={vendor.status === "suspended" ? "secondary" : "danger"}
            disabled={action.busy}
            onPress={() =>
              action.confirm(vendor.status === "suspended" ? "Reactivate listing?" : "Suspend listing?", vendor.name, () =>
                adminApi.updateVendor(vendor.id, { status: vendor.status === "suspended" ? "active" : "suspended", reviewNote: vendor.reviewNote ?? "" })
              )
            }
          />
        ) : null}
      </View>

      {superAdmin ? (
        <View style={work.stack}>
          <SectionTitle>Trust and placement</SectionTitle>
          <Button
            title={vendor.verified ? "Remove verified badge" : "Give verified badge"}
            icon="shield-checkmark-outline"
            variant="secondary"
            disabled={action.busy}
            onPress={() =>
              action.confirm(
                vendor.verified ? "Remove verified badge?" : "Give verified badge?",
                t(vendor.verified ? "unverifyBody" : "verifyBody", { name: vendor.name }),
                () => adminApi.verifyPartner("vendors", vendor.id, !vendor.verified)
              )
            }
          />
          {vendor.boostStatus !== "boosted" ? (
            <Field label={t("s_boost_length_days")} value={duration} onChangeText={setDuration} keyboardType="number-pad" />
          ) : null}
          <Button
            title={vendor.boostStatus === "boosted" ? "Remove boost" : "Boost vendor"}
            icon="star-outline"
            variant="secondary"
            disabled={action.busy || (vendor.boostStatus !== "boosted" && !durationValid)}
            onPress={() =>
              action.confirm(
                vendor.boostStatus === "boosted" ? "Remove boost?" : "Boost vendor?",
                vendor.boostStatus === "boosted" ? t("unboostBody", { name: vendor.name }) : t("boostBody", { name: vendor.name, days: duration }),
                () => adminApi.boostPartner("vendors", vendor.id, vendor.boostStatus !== "boosted", Number(duration))
              )
            }
          />
        </View>
      ) : null}
    </>
  );
}
