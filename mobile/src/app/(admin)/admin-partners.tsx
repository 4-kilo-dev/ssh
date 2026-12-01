import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter, type Href } from "expo-router";
import { adminApi, type AdminVenue, type AdminVendor, type PayoutAccount, type SettlementMode } from "@/api/admin";
import { AdminPage, adminKeys, adminStyles, Choices, Detail, etb, human, useAdminAction, useSuperAdmin } from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Card, Notice } from "@/ui/Layout";
import { Text } from "@/ui/Text";

function PayoutAccountReview({ venueId, item }: { venueId: string; item: PayoutAccount }) {
  const action = useAdminAction(); const [provider, setProvider] = useState(item.gatewayProvider ?? ""); const [subaccount, setSubaccount] = useState(item.gatewaySubaccountId ?? "");
  return <Card style={adminStyles.card}><Text variant="label">{human(item.provider)} · {item.verified ? "Verified" : "Unverified"}</Text><Detail label="Account holder" value={item.accountHolderName} /><Detail label="Account number" value={item.accountNumber} />{action.feedback}
    <Button title={item.verified ? "Remove verification" : "Verify payout account"} variant="secondary" disabled={action.busy} onPress={() => action.confirm("Change payout account verification?", item.verified ? "Remove this account's verified status." : "Confirm you have checked the account holder and destination account with the venue.", () => adminApi.updatePayoutAccount(venueId, item.id, { verified: !item.verified }))} />
    <Field label="Gateway provider (optional)" value={provider} onChangeText={setProvider} autoCapitalize="none" /><Field label="Gateway subaccount ID (optional)" value={subaccount} onChangeText={setSubaccount} autoCapitalize="none" />
    <Button title="Save gateway mapping" variant="secondary" disabled={action.busy || Boolean(provider.trim()) !== Boolean(subaccount.trim())} onPress={() => action.confirm("Update gateway mapping?", "Use only the provider and subaccount issued for this venue by the actual payment gateway.", () => adminApi.updatePayoutAccount(venueId, item.id, { gatewayProvider: provider.trim() || null, gatewaySubaccountId: subaccount.trim() || null }))} />
  </Card>;
}
function VenueControls({ venue }: { venue: AdminVenue }) {
  const superAdmin = useSuperAdmin(); const action = useAdminAction(); const router = useRouter();
  const [mode, setMode] = useState(venue.managementMode); const [listing, setListing] = useState(venue.listingStatus);
  const [settlement, setSettlement] = useState<SettlementMode | "default">(venue.settlementMode ?? "default");
  const [commission, setCommission] = useState<"default" | "percentage" | "fixed">(venue.commissionTypeOverride ?? "default"); const [value, setValue] = useState(venue.commissionValueOverride?.toString() ?? "");
  const [duration, setDuration] = useState("30");
  const canEdit = superAdmin || venue.managementMode !== "self_managed";
  const accounts = useQuery({ queryKey: adminKeys("payout-accounts", venue.id), queryFn: () => adminApi.payoutAccounts(venue.id), enabled: canEdit });
  const valid = value.trim() === "" || Number.isInteger(Number(value)) && Number(value) >= 0 && (commission !== "percentage" || Number(value) <= 100);
  return <>
    {action.feedback}
    <Detail label="Starting price" value={etb(venue.startingPriceEtb)} /><Detail label="Deposit" value={venue.depositType === "percentage" ? `${venue.depositValue}%` : etb(venue.depositValue)} />
    {canEdit ? <>
      <Button title="Open venue workspace" onPress={() => router.push(`/venue-business?venueId=${encodeURIComponent(venue.id)}` as Href)} />
      <Choices label="Management mode" value={mode} values={["concierge_managed", "co_managed", "self_managed"]} onChange={setMode} /><Choices label="Listing status" value={listing} values={["draft", "published", "archived"]} onChange={setListing} />
      <Button title="Save listing status" disabled={action.busy || mode === venue.managementMode && listing === venue.listingStatus} variant="secondary" onPress={() => action.confirm("Update venue listing?", `${venue.name} → ${human(listing)}, ${human(mode)}. Publication is checked by the server.`, () => adminApi.updateVenue(venue.id, { managementMode: mode, listingStatus: listing }))} />
      <Text variant="heading">Settlement overrides</Text><Choices label="Settlement mode" value={settlement} values={["default", "platform_collected", "direct_to_venue", "gateway_split"]} onChange={setSettlement} /><Choices label="Commission type" value={commission} values={["default", "percentage", "fixed"]} onChange={setCommission} /><Field label="Commission value (blank uses default)" value={value} onChangeText={setValue} keyboardType="number-pad" />
      <Button title="Save venue settlement" variant="secondary" loading={action.busy} disabled={!valid} onPress={() => action.confirm("Update venue settlement?", `Apply these settlement and commission overrides to ${venue.name}.`, () => adminApi.updateVenue(venue.id, { settlementMode: settlement === "default" ? null : settlement, commissionTypeOverride: commission === "default" ? null : commission, commissionValueOverride: value.trim() ? Number(value) : null }))} />
      <Text variant="heading">Payout account verification</Text>{accounts.isPending ? <Text>Loading payout accounts…</Text> : accounts.isError ? <Button title="Retry payout accounts" variant="secondary" onPress={() => { void accounts.refetch(); }} /> : accounts.data?.length ? accounts.data.map(item => <PayoutAccountReview key={`${item.id}:${item.verified}`} venueId={venue.id} item={item} />) : <Notice>No payout accounts yet. The venue owner can add one in the workspace.</Notice>}
    </> : <Notice>This self-managed venue's workspace is restricted to its own staff and Super Admin.</Notice>}
    {superAdmin ? <>
      <Text variant="heading">Trust and placement</Text>
      <Button title={venue.verified ? "Remove verified badge" : "Grant verified badge"} variant="secondary" disabled={action.busy} onPress={() => action.confirm("Change verification badge?", venue.verified ? `Remove verification from ${venue.name}.` : `Confirm the venue verification process for ${venue.name} is complete.`, () => adminApi.verifyPartner("venues", venue.id, !venue.verified))} />
      {venue.boostStatus !== "boosted" ? <Field label="Boost duration (days)" value={duration} onChangeText={setDuration} keyboardType="number-pad" /> : null}
      <Button title={venue.boostStatus === "boosted" ? "Remove boost" : "Grant boost"} variant="secondary" disabled={action.busy || venue.boostStatus !== "boosted" && (!Number.isInteger(Number(duration)) || Number(duration) <= 0)} onPress={() => action.confirm("Change venue placement?", venue.boostStatus === "boosted" ? `Remove the boost for ${venue.name}.` : `Boost ${venue.name} for ${duration} days.`, () => adminApi.boostPartner("venues", venue.id, venue.boostStatus !== "boosted", Number(duration)))} />
    </> : null}
  </>;
}
function VenueCard({ venue }: { venue: AdminVenue }) {
  const [open, setOpen] = useState(false);
  return <Card style={adminStyles.card}><Text variant="heading">{venue.name}</Text><Text variant="caption">{venue.area} · {venue.type}</Text><Text>{human(venue.listingStatus)} · {human(venue.managementMode)}</Text><Button title={open ? "Close venue" : "Manage venue"} compact variant="secondary" onPress={() => setOpen(!open)} />{open ? <VenueControls venue={venue} /> : null}</Card>;
}
function VendorCard({ vendor }: { vendor: AdminVendor }) {
  const [open, setOpen] = useState(false); const [note, setNote] = useState(vendor.reviewNote ?? ""); const [duration, setDuration] = useState("30");
  const action = useAdminAction(); const superAdmin = useSuperAdmin();
  const review = (status: AdminVendor["applicationStatus"]) => action.confirm("Update vendor application?", `${vendor.name} → ${human(status)}. ${note.trim()}`, () => adminApi.updateVendor(vendor.id, { applicationStatus: status, reviewNote: note.trim(), ...(status === "approved" ? { status: "active" as const } : {}) }));
  return <Card style={adminStyles.card}><Text variant="heading">{vendor.name}</Text><Text variant="caption">{human(vendor.category)} · {vendor.area ?? "Area not supplied"}</Text><Text>{human(vendor.applicationStatus)} · {human(vendor.status)}</Text><Button title={open ? "Close application" : "Review application"} compact variant="secondary" onPress={() => setOpen(!open)} />{open ? <>
    <Detail label="Description" value={vendor.description} /><Detail label="Services" value={vendor.services.join(", ")} /><Detail label="Starting price" value={vendor.startingPriceEtb == null ? "Not supplied" : etb(vendor.startingPriceEtb)} /><Detail label="Phone" value={vendor.phone} /><Detail label="Email" value={vendor.email} />{action.feedback}<Field label="Review note for vendor" value={note} onChangeText={setNote} multiline />
    {vendor.applicationStatus !== "approved" ? <Button title="Approve application" disabled={action.busy} onPress={() => review("approved")} /> : null}
    <Button title="Request changes" variant="secondary" disabled={action.busy || !note.trim()} onPress={() => review("needs_changes")} />
    {vendor.applicationStatus !== "rejected" ? <Button title="Reject application" variant="danger" disabled={action.busy || !note.trim()} onPress={() => review("rejected")} /> : null}
    {vendor.applicationStatus === "approved" ? <Button title={vendor.status === "suspended" ? "Reactivate listing" : "Suspend listing"} variant="secondary" disabled={action.busy} onPress={() => action.confirm("Change vendor listing status?", `${vendor.name}: ${vendor.status === "suspended" ? "Active" : "Suspended"}`, () => adminApi.updateVendor(vendor.id, { status: vendor.status === "suspended" ? "active" : "suspended", reviewNote: note.trim() }))} /> : null}
    {superAdmin ? <><Button title={vendor.verified ? "Remove verification" : "Grant verification"} variant="secondary" disabled={action.busy} onPress={() => action.confirm("Change vendor verification?", vendor.verified ? `Remove verification from ${vendor.name}.` : `Confirm ${vendor.name} has completed the verification process.`, () => adminApi.verifyPartner("vendors", vendor.id, !vendor.verified))} />{vendor.boostStatus !== "boosted" ? <Field label="Boost duration (days)" value={duration} onChangeText={setDuration} keyboardType="number-pad" /> : null}<Button title={vendor.boostStatus === "boosted" ? "Remove boost" : "Grant boost"} variant="secondary" disabled={action.busy || vendor.boostStatus !== "boosted" && (!Number.isInteger(Number(duration)) || Number(duration) <= 0)} onPress={() => action.confirm("Change vendor placement?", vendor.boostStatus === "boosted" ? `Remove the boost for ${vendor.name}.` : `Boost ${vendor.name} for ${duration} days.`, () => adminApi.boostPartner("vendors", vendor.id, vendor.boostStatus !== "boosted", Number(duration)))} /></> : null}
  </> : null}</Card>;
}
export default function AdminPartners() {
  const [tab, setTab] = useState("venues"); const [search, setSearch] = useState(""); const [filter, setFilter] = useState("all");
  const venues = useQuery({ queryKey: adminKeys("venues"), queryFn: adminApi.venues }); const vendors = useQuery({ queryKey: adminKeys("vendors"), queryFn: adminApi.vendors });
  const match = (name: string, area: string | null) => `${name} ${area ?? ""}`.toLowerCase().includes(search.trim().toLowerCase());
  const visibleVenues = (venues.data ?? []).filter(v => match(v.name, v.area) && (filter === "all" || v.listingStatus === filter)); const visibleVendors = (vendors.data ?? []).filter(v => match(v.name, v.area) && (filter === "all" || v.applicationStatus === filter));
  return <AdminPage title="Partners" query={tab === "venues" ? venues : vendors}><Choices label="Directory" value={tab} values={["venues", "vendors"]} onChange={next => { setTab(next); setFilter("all"); }} /><Field label="Search loaded partners" value={search} onChangeText={setSearch} placeholder="Name or area" /><Choices label="Status" value={filter} values={tab === "venues" ? ["all", "draft", "published", "archived"] : ["all", "pending", "needs_changes", "approved", "rejected"]} onChange={setFilter} />
    {tab === "venues" ? visibleVenues.length ? visibleVenues.map(venue => <VenueCard key={`${venue.id}:${venue.managementMode}:${venue.listingStatus}:${venue.verified}:${venue.boostStatus}`} venue={venue} />) : <Notice>No matching venues.</Notice> : <><Text variant="caption">Up to 200 vendor records returned by the server.</Text>{visibleVendors.length ? visibleVendors.map(vendor => <VendorCard key={`${vendor.id}:${vendor.status}:${vendor.applicationStatus}:${vendor.verified}:${vendor.boostStatus}`} vendor={vendor} />) : <Notice>No matching vendors.</Notice>}</>}
  </AdminPage>;
}
