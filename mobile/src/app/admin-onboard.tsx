import { useT } from "@/i18n";
import { useState } from "react";
import { Share, View } from "react-native";
import { useRouter } from "expo-router";
import { adminApi, type ManagementMode, type OnboardResult } from "@/api/admin";
import { API_URL } from "@/config";
import { AdminPage, Choices, useAdminAction } from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Notice, layout } from "@/ui/Layout";
import { Hero, SectionTitle, work } from "@/ui/Work";

const MODES = ["concierge_managed", "co_managed", "self_managed"] as const;
const MODE_HELP: Record<ManagementMode, string> = {
  concierge_managed: "Our team runs bookings for the venue. A manager is optional.",
  co_managed: "Our team and the venue's manager share the work.",
  self_managed: "The venue's own manager runs everything.",
};
const MODE_NAME: Record<ManagementMode, string> = { concierge_managed: "Concierge", co_managed: "Co-managed", self_managed: "Self managed" };

export default function AdminOnboard() {
  const t = useT();
  const router = useRouter();
  const action = useAdminAction();
  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [type, setType] = useState("");
  const [description, setDescription] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [policies, setPolicies] = useState("");
  const [mode, setMode] = useState<ManagementMode>("concierge_managed");
  const [status, setStatus] = useState<"draft" | "published">("draft");
  const [price, setPrice] = useState("0");
  const [depositType, setDepositType] = useState<"percentage" | "fixed">("percentage");
  const [deposit, setDeposit] = useState("25");
  const [manager, setManager] = useState("");
  const [managerPhone, setManagerPhone] = useState("");
  const [managerTitle, setManagerTitle] = useState("");
  const [result, setResult] = useState<OnboardResult | null>(null);

  const isWhole = (v: string) => v.trim() !== "" && Number.isInteger(Number(v)) && Number(v) >= 0;
  const priceOk = isWhole(price);
  const depositOk = isWhole(deposit) && (depositType !== "percentage" || Number(deposit) <= 100);
  const emailOk = !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const managerOk = mode === "concierge_managed" || managerPhone.trim().length >= 9;
  const valid = Boolean(name.trim() && area.trim() && type.trim()) && priceOk && depositOk && emailOk && managerOk;

  const reset = () => {
    setResult(null);
    setName(""); setArea(""); setType(""); setDescription(""); setPhone(""); setEmail(""); setPolicies("");
    setManager(""); setManagerPhone(""); setManagerTitle("");
  };

  if (result) {
    const invite = result.inviteUrl ? new URL(result.inviteUrl, API_URL).toString() : null;
    return (
      <AdminPage title={t("s_onboard_a_venue")}>
        <Hero title={t("venueCreated", { name: result.venueName })} subtitle={t("s_it_s_now_in_the_partner_directory")} />
        {invite ? (
          <>
            <Notice tone="warning">{t("s_send_this_private_password_link_only")}</Notice>
            <Button title={t("s_share_manager_invitation")} icon="share-outline" onPress={() => void Share.share({ message: invite }).catch(() => {})} />
          </>
        ) : (
          <Notice>{t("s_no_manager_invitation_was_needed")}</Notice>
        )}
        <Button title={t("s_view_in_partners")} variant="secondary" onPress={() => router.navigate({ pathname: "/admin-partners", params: { view: "venues", at: String(Date.now()) } })} />
        <Button title={t("s_onboard_another_venue")} variant="ghost" onPress={reset} />
      </AdminPage>
    );
  }

  return (
    <AdminPage
      title={t("s_onboard_a_venue")}
      footer={
        <Button
          title={t("createVenue")}
          style={layout.flex}
          loading={action.busy}
          disabled={!valid}
          onPress={() =>
            action.confirm(
              "Create partner venue?",
              t(status === "draft" ? "onboardConfirmDraft" : "onboardConfirmLive", { name: name.trim() }),
              async () =>
                setResult(
                  await adminApi.onboard({
                    venueName: name.trim(), area: area.trim(), type: type.trim(), description: description.trim(),
                    contactPhone: phone.trim(), contactEmail: email.trim(), policies: policies.trim(),
                    managementMode: mode, listingStatus: status, startingPriceEtb: Number(price), depositType, depositValue: Number(deposit),
                    managerName: manager.trim() || undefined, managerPhone: managerPhone.trim() || undefined, managerTitle: managerTitle.trim() || undefined,
                  })
                ),
              "Venue created."
            )
          }
        />
      }
    >
      {action.feedback}
      <View>
        <SectionTitle>1 · Venue</SectionTitle>
        <View style={work.stack}>
          <Field label={t("venueName")} value={name} onChangeText={setName} />
          <Field label={t("area")} value={area} onChangeText={setArea} placeholder={t("venueAreaPlaceholder")} />
          <Field label={t("s_venue_type")} value={type} onChangeText={setType} placeholder={t("s_hotel_ballroom_garden_event_hall")} />
          <Field label={t("s_description_optional")} value={description} onChangeText={setDescription} multiline />
          <Field label={t("s_contact_phone_optional")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <Field label={t("s_contact_email_optional")} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" error={emailOk ? null : "Enter a valid email address"} />
          <Field label={t("s_policies_optional")} value={policies} onChangeText={setPolicies} multiline />
        </View>
      </View>

      <View style={work.stack}>
        <SectionTitle>2 · How it's run</SectionTitle>
        <Choices label={t("s_management")} value={mode} values={MODES} onChange={setMode} format={(m) => MODE_NAME[m]} />
        <Notice>{MODE_HELP[mode]}</Notice>
        <Choices label={t("s_start_as")} value={status} values={["draft", "published"] as const} onChange={setStatus} format={(s) => (s === "draft" ? "Draft" : "Live")} />
      </View>

      <View style={work.stack}>
        <SectionTitle>3 · Pricing</SectionTitle>
        <Field label={t("s_starting_price_etb")} value={price} onChangeText={setPrice} keyboardType="number-pad" error={priceOk ? null : "Enter a whole number"} />
        <Choices label={t("s_deposit")} value={depositType} values={["percentage", "fixed"] as const} onChange={setDepositType} format={(d) => (d === "percentage" ? "Percentage" : "Fixed amount")} />
        <Field
          label={depositType === "percentage" ? "Deposit (%)" : "Deposit (ETB)"}
          value={deposit}
          onChangeText={setDeposit}
          keyboardType="number-pad"
          error={depositOk ? null : depositType === "percentage" ? "Enter 0–100" : "Enter a whole number"}
        />
      </View>

      <View style={work.stack}>
        <SectionTitle>{mode === "concierge_managed" ? "4 · Manager (optional)" : "4 · Manager"}</SectionTitle>
        <Field label={t("s_manager_name")} value={manager} onChangeText={setManager} />
        <Field
          label={t("s_manager_phone")}
          value={managerPhone}
          onChangeText={setManagerPhone}
          keyboardType="phone-pad"
          error={managerOk ? null : "A manager phone is needed unless the venue is concierge managed"}
        />
        <Field label={t("s_manager_title_optional")} value={managerTitle} onChangeText={setManagerTitle} />
      </View>
    </AdminPage>
  );
}
