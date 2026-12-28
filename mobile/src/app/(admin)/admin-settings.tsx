import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminApi, type SettlementSettings } from "@/api/admin";
import { AdminPage, adminKeys, Choices, Detail, human, useAdminAction, useSuperAdmin } from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Card, Notice } from "@/ui/Layout";
import { Text } from "@/ui/Text";

const numeric = [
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
const receiving = [
  "platformCbeAccountNumber",
  "platformCbeAccountHolder",
  "platformTelebirrMerchantCode",
  "platformTelebirrPhone",
] as const;
function SettingsForm({ settings }: { settings: SettlementSettings }) {
  const superAdmin = useSuperAdmin();
  const action = useAdminAction();
  const [mode, setMode] = useState(settings.defaultSettlementMode);
  const [commission, setCommission] = useState(settings.defaultCommissionType);
  const [basis, setBasis] = useState(settings.defaultCommissionBasis);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries([...numeric, ...receiving].map((key) => [key, String(settings[key] ?? "")])),
  );
  const bounds: Record<string, [number, number]> = {
    venueMinPriceFloorPct: [1, 100],
    vendorMinPriceFloorPct: [1, 100],
    checkoutHoldMinutes: [1, 60],
    paymentVerificationSlaHours: [1, 168],
    onboardingGraceDays: [0, 730],
    relistingFloorEtb: [2001, Number.MAX_SAFE_INTEGER],
    minCreditTopupEtb: [1, Number.MAX_SAFE_INTEGER],
  };
  const valid =
    Object.entries(bounds).every(
      ([key, [min, max]]) => Number(values[key]) >= min && Number(values[key]) <= max,
    ) &&
    numeric.every(
      (key) =>
        values[key].trim() !== "" &&
        Number.isInteger(Number(values[key])) &&
        Number(values[key]) >= (key === "premiumBoostDurationDays" ? 1 : 0),
    ) &&
    (commission !== "percentage" || Number(values.defaultCommissionValue) <= 100) &&
    receiving.every((key) => values[key].trim());
  if (!superAdmin)
    return (
      <>
        <Notice>Settlement settings are read-only for Operations accounts.</Notice>
        <Card>
          {Object.entries(settings)
            .filter(([key]) => !["id", "createdAt", "updatedAt"].includes(key))
            .map(([key, value]) => (
              <Detail
                key={key}
                label={human(key)}
                value={typeof value === "string" ? human(value) : String(value)}
              />
            ))}
        </Card>
      </>
    );
  return (
    <>
      {action.feedback}
      <Card>
        <Text variant="heading">Collection and commission</Text>
        <Choices
          label="Default settlement mode"
          value={mode}
          values={["platform_collected", "direct_to_venue", "gateway_split"]}
          onChange={setMode}
        />
        <Choices
          label="Commission type"
          value={commission}
          values={["percentage", "fixed"]}
          onChange={setCommission}
        />
        <Choices
          label="Commission basis"
          value={basis}
          values={["payment", "subtotal"]}
          onChange={setBasis}
        />
        {numeric.map((key) => (
          <Field
            key={key}
            label={human(key)}
            hint={
              bounds[key]
                ? "Minimum " +
                  bounds[key][0] +
                  (bounds[key][1] === Number.MAX_SAFE_INTEGER ? "" : " · Maximum " + bounds[key][1])
                : undefined
            }
            value={values[key]}
            onChangeText={(text) => setValues((current) => ({ ...current, [key]: text }))}
            keyboardType="number-pad"
          />
        ))}
      </Card>
      <Card>
        <Text variant="heading">Platform receiving accounts</Text>
        {receiving.map((key) => (
          <Field
            key={key}
            label={human(key)}
            value={values[key]}
            onChangeText={(text) => setValues((current) => ({ ...current, [key]: text }))}
          />
        ))}
      </Card>
      <Button
        title="Save platform settings"
        loading={action.busy}
        disabled={!valid}
        onPress={() =>
          action.confirm(
            "Update platform settlement settings?",
            "These defaults apply to the platform. Verify all commission values and receiving accounts before saving.",
            () =>
              adminApi.updateSettings({
                defaultSettlementMode: mode,
                defaultCommissionType: commission,
                defaultCommissionBasis: basis,
                ...Object.fromEntries(numeric.map((key) => [key, Number(values[key])])),
                ...Object.fromEntries(receiving.map((key) => [key, values[key].trim()])),
              }),
          )
        }
      />
    </>
  );
}
export default function AdminSettings() {
  const list = useQuery({ queryKey: adminKeys("settings"), queryFn: adminApi.settings });
  return (
    <AdminPage title="Settlement settings" query={list}>
      {list.data ? <SettingsForm settings={list.data} /> : null}
    </AdminPage>
  );
}
