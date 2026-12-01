import { useState } from "react";
import { View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { adminApi, type SettlementSettings } from "@/api/admin";
import { AdminPage, Choices, adminKeys, useAdminAction, useSuperAdmin } from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Notice, layout } from "@/ui/Layout";
import { KeyValue, RowGroup, SectionTitle, etb, work } from "@/ui/Work";

const NUMERIC = ["defaultCommissionValue", "annualVenueSubscriptionEtb", "annualVendorSubscriptionEtb", "premiumBoostPriceEtb", "premiumBoostDurationDays"] as const;
const RECEIVING = ["platformCbeAccountNumber", "platformCbeAccountHolder", "platformTelebirrMerchantCode", "platformTelebirrPhone"] as const;
type Key = (typeof NUMERIC)[number] | (typeof RECEIVING)[number];

const LABELS: Record<Key, string> = {
  defaultCommissionValue: "Commission",
  annualVenueSubscriptionEtb: "Venue subscription (ETB / year)",
  annualVendorSubscriptionEtb: "Vendor subscription (ETB / year)",
  premiumBoostPriceEtb: "Boost price (ETB)",
  premiumBoostDurationDays: "Boost length (days)",
  platformCbeAccountNumber: "CBE account number",
  platformCbeAccountHolder: "CBE account holder",
  platformTelebirrMerchantCode: "Telebirr merchant code",
  platformTelebirrPhone: "Telebirr phone",
};
const MODE_NAME: Record<SettlementSettings["defaultSettlementMode"], string> = {
  platform_collected: "We collect, then pay venues",
  direct_to_venue: "Customers pay venues directly",
  gateway_split: "Payment gateway splits it",
};

export default function AdminSettings() {
  const list = useQuery({ queryKey: adminKeys("settings"), queryFn: adminApi.settings });
  const superAdmin = useSuperAdmin();
  return (
    <AdminPage title="Settlement settings" query={list}>
      {list.data ? superAdmin ? <SettingsForm key={JSON.stringify(list.data)} settings={list.data} /> : <ReadOnly settings={list.data} /> : null}
    </AdminPage>
  );
}

function ReadOnly({ settings: s }: { settings: SettlementSettings }) {
  return (
    <>
      <Notice>Only a Super Admin can change these settings.</Notice>
      <RowGroup title="Collection and commission">
        <KeyValue label="Default collection" value={MODE_NAME[s.defaultSettlementMode]} />
        <KeyValue label="Commission" value={s.defaultCommissionType === "percentage" ? `${s.defaultCommissionValue}% of ${s.defaultCommissionBasis}` : `${etb(s.defaultCommissionValue)} per ${s.defaultCommissionBasis}`} />
        <KeyValue label="Venue subscription" value={`${etb(s.annualVenueSubscriptionEtb)} / year`} />
        <KeyValue label="Vendor subscription" value={`${etb(s.annualVendorSubscriptionEtb)} / year`} />
        <KeyValue label="Boost" value={`${etb(s.premiumBoostPriceEtb)} for ${s.premiumBoostDurationDays} days`} />
      </RowGroup>
      <RowGroup title="Receiving accounts">
        {RECEIVING.map((k) => (
          <KeyValue key={k} label={LABELS[k]} value={String(s[k] ?? "—")} mono />
        ))}
      </RowGroup>
    </>
  );
}

function SettingsForm({ settings }: { settings: SettlementSettings }) {
  const action = useAdminAction();
  const [mode, setMode] = useState(settings.defaultSettlementMode);
  const [commission, setCommission] = useState(settings.defaultCommissionType);
  const [basis, setBasis] = useState(settings.defaultCommissionBasis);
  const [values, setValues] = useState<Record<Key, string>>(
    () => Object.fromEntries([...NUMERIC, ...RECEIVING].map((k) => [k, String(settings[k] ?? "")])) as Record<Key, string>
  );
  const set = (k: Key) => (text: string) => setValues((v) => ({ ...v, [k]: text }));
  const numberError = (k: (typeof NUMERIC)[number]) => {
    const v = values[k];
    const min = k === "premiumBoostDurationDays" ? 1 : 0;
    if (v.trim() === "" || !Number.isInteger(Number(v)) || Number(v) < min) return `Enter a whole number${min ? " from 1" : ""}`;
    if (k === "defaultCommissionValue" && commission === "percentage" && Number(v) > 100) return "A percentage can't be over 100";
    return null;
  };
  const valid = NUMERIC.every((k) => !numberError(k)) && RECEIVING.every((k) => values[k].trim());

  const field = (k: (typeof NUMERIC)[number], labelText = LABELS[k]) => (
    <Field key={k} label={labelText} value={values[k]} onChangeText={set(k)} keyboardType="number-pad" error={numberError(k)} />
  );

  return (
    <>
      {action.feedback}
      <View style={work.stack}>
        <SectionTitle>Collection</SectionTitle>
        <Choices label="By default" value={mode} values={["platform_collected", "direct_to_venue", "gateway_split"] as const} onChange={setMode} format={(m) => MODE_NAME[m]} />
      </View>
      <View style={work.stack}>
        <SectionTitle>Commission</SectionTitle>
        <Choices label="Type" value={commission} values={["percentage", "fixed"] as const} onChange={setCommission} format={(c) => (c === "percentage" ? "Percentage" : "Fixed amount")} />
        <Choices label="Charged on" value={basis} values={["payment", "subtotal"] as const} onChange={setBasis} format={(b) => (b === "payment" ? "Each payment" : "Booking subtotal")} />
        {field("defaultCommissionValue", commission === "percentage" ? "Commission (%)" : "Commission (ETB)")}
      </View>
      <View style={work.stack}>
        <SectionTitle>Fees</SectionTitle>
        {field("annualVenueSubscriptionEtb")}
        {field("annualVendorSubscriptionEtb")}
        {field("premiumBoostPriceEtb")}
        {field("premiumBoostDurationDays")}
      </View>
      <View style={work.stack}>
        <SectionTitle>Where customers pay us</SectionTitle>
        {RECEIVING.map((k) => (
          <Field key={k} label={LABELS[k]} value={values[k]} onChangeText={set(k)} autoCapitalize="none" error={values[k].trim() ? null : "Required"} />
        ))}
      </View>
      <View style={layout.row}>
        <Button
          title="Save settings"
          style={layout.flex}
          loading={action.busy}
          disabled={!valid}
          onPress={() =>
            action.confirm("Save platform settings?", "These defaults apply across the platform. Check the commission and receiving accounts before saving.", () =>
              adminApi.updateSettings({
                defaultSettlementMode: mode,
                defaultCommissionType: commission,
                defaultCommissionBasis: basis,
                ...Object.fromEntries(NUMERIC.map((k) => [k, Number(values[k])])),
                ...Object.fromEntries(RECEIVING.map((k) => [k, values[k].trim()])),
              })
            )
          }
        />
      </View>
    </>
  );
}
