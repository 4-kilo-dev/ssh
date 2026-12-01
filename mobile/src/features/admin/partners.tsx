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
          { key: "venues", label: "Venues", count: venueData.length },
          { key: "vendors", label: "Vendors", count: vendorData.length },
        ]}
      />
      <SearchBar value={search} onChange={setSearch} placeholder={view === "venues" ? "Venue name or area" : "Vendor name, category or area"} />
      {view === "venues" ? (
        <>
          <FilterTabs<VenueFilter>
            value={venueFilter}
            onChange={setVenueFilter}
            options={[
              { key: "all", label: "All" },
              { key: "published", label: "Live", count: venueCount("published") },
              { key: "draft", label: "Draft", count: venueCount("draft") },
              { key: "archived", label: "Archived", count: venueCount("archived") },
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
            <NothingHere text="No matching venues" />
          )}
        </>
      ) : (
        <>
          <FilterTabs<VendorFilter>
            value={vendorFilter}
            onChange={setVendorFilter}
            options={[
              { key: "all", label: "All" },
              { key: "pending", label: "To review", count: vendorCount("pending") },
              { key: "needs_changes", label: "Needs changes", count: vendorCount("needs_changes") },
              { key: "approved", label: "Approved", count: vendorCount("approved") },
              { key: "rejected", label: "Rejected", count: vendorCount("rejected") },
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
            <NothingHere text="No matching vendors" />
          )}
        </>
      )}
    </View>
  );
}

/* ---------------- Venue detail ---------------- */

export function VenueDetail({ id }: { id: string }) {
  const list = useAdminVenues();
  const venue = list.data?.find((v) => v.id === id);
  const router = useRouter();
  const superAdmin = useSuperAdmin();
  const canEdit = Boolean(venue && (superAdmin || venue.managementMode !== "self_managed"));
  const action = useAdminAction();
  return (
    <AdminPage
      title="Venue"
      query={list}
      footer={
        venue && canEdit ? (
          <Button
            title="Open venue workspace"
            icon="business-outline"
            style={layout.flex}
            onPress={() => router.push(`/venue-business?venueId=${encodeURIComponent(venue.id)}` as Href)}
          />
        ) : undefined
      }
    >
      {!venue ? <Notice tone="warning">This venue is no longer in the list.</Notice> : <VenueBody key={`${venue.id}:${venue.listingStatus}:${venue.managementMode}:${venue.verified}:${venue.boostStatus}`} venue={venue} canEdit={canEdit} action={action} />}
    </AdminPage>
  );
}

function VenueBody({ venue, canEdit, action }: { venue: AdminVenue; canEdit: boolean; action: Action }) {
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
      <RowGroup title="Pricing">
        <KeyValue label="Starting price" value={etb(venue.startingPriceEtb)} />
        <KeyValue label="Deposit" value={venue.depositType === "percentage" ? `${venue.depositValue}%` : etb(venue.depositValue)} />
        <KeyValue label="Management" value={MODE_NAME[venue.managementMode]} />
      </RowGroup>

      {canEdit ? (
        <>
          <View style={work.stack}>
            <SectionTitle>Listing</SectionTitle>
            <Choices label="Management" value={mode} values={["concierge_managed", "co_managed", "self_managed"] as const} onChange={setMode} format={(m) => MODE_NAME[m]} />
            <Choices label="Visibility" value={listing} values={["draft", "published", "archived"] as const} onChange={setListing} format={(s) => (s === "published" ? "Live" : human(s))} />
            <Button
              title="Save listing"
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
            <Choices label="Who collects payments" value={settlement} values={["default", "platform_collected", "direct_to_venue", "gateway_split"] as const} onChange={setSettlement} format={(s) => (s === "default" ? "Platform default" : human(s))} />
            <Choices label="Commission" value={commission} values={["default", "percentage", "fixed"] as const} onChange={setCommission} format={(s) => (s === "default" ? "Platform default" : human(s))} />
            <Field
              label={commission === "fixed" ? "Commission (ETB)" : "Commission (%)"}
              value={value}
              onChangeText={setValue}
              keyboardType="number-pad"
              hint="Leave empty to use the platform default"
              error={commissionValid ? null : "Enter a whole number (0–100 for a percentage)"}
            />
            <Button
              title="Save settlement"
              variant="secondary"
              disabled={action.busy || !commissionValid}
              onPress={() =>
                action.confirm("Update venue settlement?", `Apply these settlement and commission settings to ${venue.name}.`, () =>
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
              <NothingHere text="Loading payout accounts…" />
            ) : accounts.isError ? (
              <Button title="Retry payout accounts" variant="secondary" onPress={() => void accounts.refetch()} />
            ) : accounts.data?.length ? (
              accounts.data.map((item) => <PayoutAccountReview key={`${item.id}:${item.verified}`} venueId={venue.id} item={item} action={action} />)
            ) : (
              <Notice>No payout accounts yet. The venue owner adds one in the workspace.</Notice>
            )}
          </View>
        </>
      ) : (
        <Notice>This self-managed venue is handled by its own staff and Super Admin.</Notice>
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
                venue.verified ? `Remove verification from ${venue.name}.` : `Confirm ${venue.name} has finished verification.`,
                () => adminApi.verifyPartner("venues", venue.id, !venue.verified)
              )
            }
          />
          {venue.boostStatus !== "boosted" ? (
            <Field label="Boost length (days)" value={duration} onChangeText={setDuration} keyboardType="number-pad" />
          ) : null}
          <Button
            title={venue.boostStatus === "boosted" ? "Remove boost" : "Boost venue"}
            icon="star-outline"
            variant="secondary"
            disabled={action.busy || (venue.boostStatus !== "boosted" && !durationValid)}
            onPress={() =>
              action.confirm(
                venue.boostStatus === "boosted" ? "Remove boost?" : "Boost venue?",
                venue.boostStatus === "boosted" ? `Remove the boost for ${venue.name}.` : `Boost ${venue.name} for ${duration} days.`,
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
        <Button title="Gateway mapping" compact variant="secondary" style={layout.flex} onPress={() => setEditing(!editing)} />
      </View>
      {editing ? (
        <>
          <Field label="Gateway provider" value={provider} onChangeText={setProvider} autoCapitalize="none" />
          <Field label="Gateway subaccount ID" value={subaccount} onChangeText={setSubaccount} autoCapitalize="none" hint="Fill both, or leave both empty" />
          <Button
            title="Save gateway mapping"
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
  const list = useAdminVendors();
  const vendor = list.data?.find((v) => v.id === id);
  const action = useAdminAction();
  return (
    <AdminPage title="Vendor" query={list}>
      {!vendor ? (
        <Notice tone="warning">This vendor is no longer in the list.</Notice>
      ) : (
        <VendorBody key={`${vendor.id}:${vendor.status}:${vendor.applicationStatus}:${vendor.verified}:${vendor.boostStatus}`} vendor={vendor} action={action} />
      )}
    </AdminPage>
  );
}

function VendorBody({ vendor, action }: { vendor: AdminVendor; action: Action }) {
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
      {vendor.reviewNote ? <Notice tone="warning">{`Last review note: ${vendor.reviewNote}`}</Notice> : null}
      <RowGroup title="Business">
        <KeyValue label="Starting price" value={vendor.startingPriceEtb == null ? "Not given" : etb(vendor.startingPriceEtb)} />
        <KeyValue label="Phone" value={vendor.phone ? formatPhone(vendor.phone) : "—"} />
        <KeyValue label="Email" value={vendor.email ?? "—"} />
      </RowGroup>
      {vendor.description ? (
        <RowGroup title="About">
          <Paragraph>{vendor.description}</Paragraph>
        </RowGroup>
      ) : null}
      {vendor.services.length ? (
        <RowGroup title="Services">
          {vendor.services.map((s) => (
            <ListRow key={s} icon="checkmark" title={s} />
          ))}
        </RowGroup>
      ) : null}

      <View style={work.stack}>
        <SectionTitle>Application</SectionTitle>
        {vendor.applicationStatus !== "approved" ? (
          <Button title="Approve application" icon="checkmark" disabled={action.busy} onPress={() => review("approved", vendor.reviewNote ?? "")} />
        ) : null}
        <ReasonAction title="Ask for changes" fieldLabel="What should the vendor change?" busy={action.busy} initial={vendor.reviewNote ?? ""} onSubmit={(note) => review("needs_changes", note)} />
        {vendor.applicationStatus !== "rejected" ? (
          <ReasonAction title="Reject application" fieldLabel="Reason (sent to the vendor)" danger busy={action.busy} onSubmit={(note) => review("rejected", note)} />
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
                vendor.verified ? `Remove verification from ${vendor.name}.` : `Confirm ${vendor.name} has finished verification.`,
                () => adminApi.verifyPartner("vendors", vendor.id, !vendor.verified)
              )
            }
          />
          {vendor.boostStatus !== "boosted" ? (
            <Field label="Boost length (days)" value={duration} onChangeText={setDuration} keyboardType="number-pad" />
          ) : null}
          <Button
            title={vendor.boostStatus === "boosted" ? "Remove boost" : "Boost vendor"}
            icon="star-outline"
            variant="secondary"
            disabled={action.busy || (vendor.boostStatus !== "boosted" && !durationValid)}
            onPress={() =>
              action.confirm(
                vendor.boostStatus === "boosted" ? "Remove boost?" : "Boost vendor?",
                vendor.boostStatus === "boosted" ? `Remove the boost for ${vendor.name}.` : `Boost ${vendor.name} for ${duration} days.`,
                () => adminApi.boostPartner("vendors", vendor.id, vendor.boostStatus !== "boosted", Number(duration))
              )
            }
          />
        </View>
      ) : null}
    </>
  );
}
