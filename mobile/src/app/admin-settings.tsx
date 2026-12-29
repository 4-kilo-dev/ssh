import { useT } from "@/i18n";
import { useState } from "react";
import { View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { adminApi, type SettlementSettings } from "@/api/admin";
import { AdminPage, Choices, adminKeys, useAdminAction, useSuperAdmin } from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Notice, layout } from "@/ui/Layout";
import { KeyValue, RowGroup, SectionTitle, etb, work } from "@/ui/Work";

const NUMERIC = [
  "defaultCommissionValue",
  "annualVenueSubscriptionEtb",
  "annualVendorSubscriptionEtb",
  "premiumBoostPriceEtb",
  "premiumBoostDurationDays",
  "initialVenueCreditEtb",
  "initialVendorCreditEtb",
  "relistingFloorEtb",
  "lowCreditThresholdEtb",
  "minCreditTopupEtb",
  "venueMinPriceFloorPct",
  "vendorMinPriceFloorPct",
  "checkoutHoldMinutes",
  "paymentVerificationSlaHours",
  "onboardingGraceDays",
] as const;
// Server-enforced limits (same as the backend validation).
const BOUNDS: Partial<Record<(typeof NUMERIC)[number], [number, number]>> = {
  venueMinPriceFloorPct: [1, 100],
  vendorMinPriceFloorPct: [1, 100],
  checkoutHoldMinutes: [1, 60],
  paymentVerificationSlaHours: [1, 168],
  onboardingGraceDays: [0, 730],
  relistingFloorEtb: [2001, Number.MAX_SAFE_INTEGER],
  minCreditTopupEtb: [1, Number.MAX_SAFE_INTEGER],
};
const RECEIVING = ["platformCbeAccountNumber", "platformCbeAccountHolder", "platformTelebirrMerchantCode", "platformTelebirrPhone"] as const;
type Key = (typeof NUMERIC)[number] | (typeof RECEIVING)[number];

const LABELS: Record<Key, string> = {
  defaultCommissionValue: "Commission",
  annualVenueSubscriptionEtb: "Venue subscription (ETB / year)",
  annualVendorSubscriptionEtb: "Vendor subscription (ETB / year)",
  premiumBoostPriceEtb: "Boost price (ETB)",
  premiumBoostDurationDays: "Boost length (days)",
  initialVenueCreditEtb: "Starting credit for new venues (ETB)",
  initialVendorCreditEtb: "Starting credit for new vendors (ETB)",
  relistingFloorEtb: "Credit needed to relist (ETB)",
  lowCreditThresholdEtb: "Low-credit alert below (ETB)",
  minCreditTopupEtb: "Smallest top-up (ETB)",
  venueMinPriceFloorPct: "Venue price floor (%)",
  vendorMinPriceFloorPct: "Vendor price floor (%)",
  checkoutHoldMinutes: "Checkout hold (minutes)",
  paymentVerificationSlaHours: "Time to verify a payment (hours)",
  onboardingGraceDays: "Grace period for new partners (days)",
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
  const t = useT();
  const list = useQuery({ queryKey: adminKeys("settings"), queryFn: adminApi.settings });
  const superAdmin = useSuperAdmin();
  return (
    <AdminPage title={t("s_settlement_settings")} query={list}>
      {list.data ? superAdmin ? <SettingsForm key={JSON.stringify(list.data)} settings={list.data} /> : <ReadOnly settings={list.data} /> : null}
    </AdminPage>
  );
}

function ReadOnly({ settings: s }: { settings: SettlementSettings }) {
  const t = useT();
  return (
    <>
      <Notice>{t("s_only_a_super_admin_can_change_these")}</Notice>
      <RowGroup title={t("s_collection_and_commission")}>
        <KeyValue label={t("s_default_collection")} value={MODE_NAME[s.defaultSettlementMode]} />
        <KeyValue label={t("opsCommission")} value={s.defaultCommissionType === "percentage" ? `${s.defaultCommissionValue}% of ${s.defaultCommissionBasis}` : `${etb(s.defaultCommissionValue)} per ${s.defaultCommissionBasis}`} />
        <KeyValue label={t("s_venue_subscription")} value={`${etb(s.annualVenueSubscriptionEtb)} / year`} />
        <KeyValue label={t("s_vendor_subscription")} value={`${etb(s.annualVendorSubscriptionEtb)} / year`} />
        <KeyValue label={t("s_boost")} value={`${etb(s.premiumBoostPriceEtb)} for ${s.premiumBoostDurationDays} days`} />
      </RowGroup>
      <RowGroup title={t("s_credits_prices_and_timing")}>
        {NUMERIC.slice(5).map((k) => (
          <KeyValue key={k} label={LABELS[k]} value={String(s[k] ?? "—")} />
        ))}
      </RowGroup>
      <RowGroup title={t("s_receiving_accounts")}>
        {RECEIVING.map((k) => (
          <KeyValue key={k} label={LABELS[k]} value={String(s[k] ?? "—")} mono />
        ))}
      </RowGroup>
    </>
  );
}

function SettingsForm({ settings }: { settings: SettlementSettings }) {
  const t = useT();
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
    if (v.trim() === "" || !Number.isInteger(Number(v)) || Number(v) < min) return t(min ? "errWholeNumberFrom1" : "errWholeNumber");
    if (k === "defaultCommissionValue" && commission === "percentage" && Number(v) > 100) return "A percentage can't be over 100";
    const bounds = BOUNDS[k];
    if (bounds && (Number(v) < bounds[0] || Number(v) > bounds[1]))
      return bounds[1] === Number.MAX_SAFE_INTEGER ? t("errAtLeast", { n: bounds[0] }) : t("errBetween", { min: bounds[0], max: bounds[1] });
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
        <Choices label={t("s_by_default")} value={mode} values={["platform_collected", "direct_to_venue", "gateway_split"] as const} onChange={setMode} format={(m) => MODE_NAME[m]} />
      </View>
      <View style={work.stack}>
        <SectionTitle>Commission</SectionTitle>
        <Choices label={t("venueType")} value={commission} values={["percentage", "fixed"] as const} onChange={setCommission} format={(c) => (c === "percentage" ? "Percentage" : "Fixed amount")} />
        <Choices label={t("s_charged_on")} value={basis} values={["payment", "subtotal"] as const} onChange={setBasis} format={(b) => (b === "payment" ? "Each payment" : "Booking subtotal")} />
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
        <SectionTitle>Credits</SectionTitle>
        {field("initialVenueCreditEtb")}
        {field("initialVendorCreditEtb")}
        {field("minCreditTopupEtb")}
        {field("lowCreditThresholdEtb")}
        {field("relistingFloorEtb")}
      </View>
      <View style={work.stack}>
        <SectionTitle>Prices and timing</SectionTitle>
        {field("venueMinPriceFloorPct")}
        {field("vendorMinPriceFloorPct")}
        {field("checkoutHoldMinutes")}
        {field("paymentVerificationSlaHours")}
        {field("onboardingGraceDays")}
      </View>
      <View style={work.stack}>
        <SectionTitle>Where customers pay us</SectionTitle>
        {RECEIVING.map((k) => (
          <Field key={k} label={LABELS[k]} value={values[k]} onChangeText={set(k)} autoCapitalize="none" error={values[k].trim() ? null : "Required"} />
        ))}
      </View>
      <View style={layout.row}>
        <Button
          title={t("s_save_settings")}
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
