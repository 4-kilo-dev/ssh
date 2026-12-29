import { useT } from "@/i18n";
import { useState } from "react";
import { Alert, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { partnerApi, type ManagedPackage, type VenuePackageInput } from "@/api/partner";
import { useVenue } from "@/api/queries";
import { etb, Panel } from "./PartnerControls";
import { space } from "@/theme";
import { Button } from "@/ui/Button";
import { Chip } from "@/ui/Chip";
import { Field } from "@/ui/Field";
import { Card, Notice, layout } from "@/ui/Layout";
import { ErrorView, LoadingView, useErrorMessage } from "@/ui/States";
import { Text } from "@/ui/Text";

export function VenuePackages({venueId, canManage}: {venueId: string; canManage: boolean}) {
  const t = useT();
  const query = useQuery({queryKey: ["managedPackages", venueId], queryFn: () => partnerApi.packages(venueId)});
  const client = useQueryClient();
  const errorMessage = useErrorMessage();
  const [editing, setEditing] = useState<ManagedPackage | "new" | null>(null);
  const invalidate = async () => {await Promise.all([client.invalidateQueries({queryKey: ["managedPackages", venueId]}), client.invalidateQueries({queryKey: ["venue", venueId]}), client.invalidateQueries({queryKey: ["venueKpis", venueId]}), client.invalidateQueries({queryKey: ["venuePackages", venueId]}), client.invalidateQueries({queryKey: ["venues"]})]);};
  const remove = useMutation({mutationFn: (id: string) => partnerApi.deletePackage(venueId, id), onSuccess: invalidate});
  return <Panel title={t("ws_packages")}>
    {canManage ? <Button title={t("s_add_package")} icon="add" compact onPress={() => setEditing("new")} /> : <Notice>{t("s_receptionists_can_view_packages_edit")}</Notice>}
    {query.isPending ? <LoadingView /> : query.isError ? <ErrorView error={query.error} onRetry={() => query.refetch()} /> : !query.data.length ? <Text>{t("s_no_packages_yet")}</Text> : query.data.map(p => <Card key={p.id} style={{gap: space.sm}}>
      <Text variant="heading">{p.name}</Text><Text>{etb(p.priceEtb)}{p.pricingModel === "per_guest" ? " / guest" : " flat"} · {p.isActive ? "Active" : "Inactive"}</Text>
      {p.description ? <Text>{p.description}</Text> : null}
      <Text variant="caption">{p.minGuests ?? "Any"}–{p.maxGuests ?? "Any"} guests</Text>
      {canManage ? <View style={layout.wrap}><Button title={t("edit")} compact variant="secondary" onPress={() => setEditing(p)} /><Button title={t("delete")} compact variant="danger" disabled={remove.isPending} onPress={() => Alert.alert(t("s_delete_package"), t("s_existing_bookings_keep_their_agreed"), [{text: t("cancel"), style: "cancel"}, {text: t("delete"), style: "destructive", onPress: () => remove.mutate(p.id)}])} /></View> : null}
    </Card>)}
    {remove.isError ? <Notice tone="danger">{errorMessage(remove.error)}</Notice> : null}
    {editing && canManage ? <PackageForm key={editing === "new" ? "new" : editing.id} venueId={venueId} initial={editing === "new" ? undefined : editing} onCancel={() => setEditing(null)} onSaved={async () => {setEditing(null); await invalidate();}} /> : null}
  </Panel>;
}

function PackageForm({venueId, initial, onSaved, onCancel}: {venueId: string; initial?: ManagedPackage; onSaved: () => Promise<void>; onCancel: () => void}) {
  const t = useT();
  const halls = useVenue(venueId);
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [hallId, setHallId] = useState(initial?.hallId ?? null);
  const [pricingModel, setPricingModel] = useState<VenuePackageInput["pricingModel"]>(initial?.pricingModel ?? "flat");
  const [price, setPrice] = useState(initial?.priceEtb.toString() ?? "");
  const [min, setMin] = useState(initial?.minGuests?.toString() ?? "");
  const [max, setMax] = useState(initial?.maxGuests?.toString() ?? "");
  const [order, setOrder] = useState(initial?.sortOrder.toString() ?? "0");
  const [active, setActive] = useState(initial?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const errorMessage = useErrorMessage();
  const save = useMutation({mutationFn: (input: VenuePackageInput) => partnerApi.savePackage(venueId, input, initial?.id), onSuccess: onSaved});
  const submit = () => {
    const priceEtb = Number(price), minGuests = min.trim() ? Number(min) : null, maxGuests = max.trim() ? Number(max) : null, sortOrder = Number(order);
    if (!name.trim() || !price.trim() || !Number.isSafeInteger(priceEtb) || priceEtb < 0 || !Number.isSafeInteger(sortOrder) || sortOrder < 0 || [minGuests, maxGuests].some(v => v !== null && (!Number.isSafeInteger(v) || v <= 0)) || (minGuests !== null && maxGuests !== null && minGuests > maxGuests)) {setError(t("s_enter_a_name_valid_nonnegative_etb_p")); return;}
    setError(null); save.mutate({name: name.trim(), description: description.trim() || null, hallId, pricingModel, priceEtb, minGuests, maxGuests, isActive: active, sortOrder});
  };
  return <Card style={{gap: space.sm}}>
    <Text variant="heading">{initial ? "Edit package" : "New package"}</Text>
    <Field label={t("s_name")} value={name} onChangeText={setName} maxLength={120} />
    <Field label={t("s_description_optional")} value={description} onChangeText={setDescription} multiline />
    <Text variant="label">{t("hall")}</Text><View style={layout.wrap}><Chip label={t("s_all_halls")} selected={!hallId} onPress={() => setHallId(null)} />{halls.data?.halls.map(h => <Chip key={h.id} label={h.name} selected={h.id === hallId} onPress={() => setHallId(h.id)} />)}</View>
    <View style={layout.wrap}><Chip label={t("s_flat_price")} selected={pricingModel === "flat"} onPress={() => setPricingModel("flat")} /><Chip label={t("v_per_guest")} selected={pricingModel === "per_guest"} onPress={() => setPricingModel("per_guest")} /></View>
    <Field label={t("s_price_etb")} value={price} onChangeText={setPrice} keyboardType="number-pad" />
    <Field label={t("s_minimum_guests_optional")} value={min} onChangeText={setMin} keyboardType="number-pad" />
    <Field label={t("s_maximum_guests_optional")} value={max} onChangeText={setMax} keyboardType="number-pad" />
    <Field label={t("s_sort_order")} value={order} onChangeText={setOrder} keyboardType="number-pad" />
    <Chip label={active ? "Active" : "Inactive"} selected={active} onPress={() => setActive(!active)} />
    {error || save.isError ? <Notice tone="danger">{error ?? errorMessage(save.error)}</Notice> : null}
    <Button title={t("s_save_package")} loading={save.isPending} onPress={submit} /><Button title={t("cancel")} variant="ghost" disabled={save.isPending} onPress={onCancel} />
  </Card>;
}
