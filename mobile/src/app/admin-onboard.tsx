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
      <AdminPage title="Onboard a venue">
        <Hero eyebrow="Venue created" title={result.venueName} subtitle="It's now in the partner directory." />
        {invite ? (
          <>
            <Notice tone="warning">Send this private password link only to the venue manager.</Notice>
            <Button title="Share manager invitation" icon="share-outline" onPress={() => void Share.share({ message: invite }).catch(() => {})} />
          </>
        ) : (
          <Notice>No manager invitation was needed.</Notice>
        )}
        <Button title="View in Partners" variant="secondary" onPress={() => router.navigate({ pathname: "/admin-partners", params: { view: "venues", at: String(Date.now()) } })} />
        <Button title="Onboard another venue" variant="ghost" onPress={reset} />
      </AdminPage>
    );
  }

  return (
    <AdminPage
      title="Onboard a venue"
      footer={
        <Button
          title="Create venue"
          style={layout.flex}
          loading={action.busy}
          disabled={!valid}
          onPress={() =>
            action.confirm(
              "Create partner venue?",
              `${name.trim()} will be saved as ${status === "draft" ? "a draft" : "live"}. A manager invitation may be issued.`,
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
          <Field label="Venue name" value={name} onChangeText={setName} />
          <Field label="Area" value={area} onChangeText={setArea} placeholder="e.g. Bole" />
          <Field label="Venue type" value={type} onChangeText={setType} placeholder="Hotel ballroom, garden, event hall…" />
          <Field label="Description (optional)" value={description} onChangeText={setDescription} multiline />
          <Field label="Contact phone (optional)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <Field label="Contact email (optional)" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" error={emailOk ? null : "Enter a valid email address"} />
          <Field label="Policies (optional)" value={policies} onChangeText={setPolicies} multiline />
        </View>
      </View>

      <View style={work.stack}>
        <SectionTitle>2 · How it's run</SectionTitle>
        <Choices label="Management" value={mode} values={MODES} onChange={setMode} format={(m) => MODE_NAME[m]} />
        <Notice>{MODE_HELP[mode]}</Notice>
        <Choices label="Start as" value={status} values={["draft", "published"] as const} onChange={setStatus} format={(s) => (s === "draft" ? "Draft" : "Live")} />
      </View>

      <View style={work.stack}>
        <SectionTitle>3 · Pricing</SectionTitle>
        <Field label="Starting price (ETB)" value={price} onChangeText={setPrice} keyboardType="number-pad" error={priceOk ? null : "Enter a whole number"} />
        <Choices label="Deposit" value={depositType} values={["percentage", "fixed"] as const} onChange={setDepositType} format={(d) => (d === "percentage" ? "Percentage" : "Fixed amount")} />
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
        <Field label="Manager name" value={manager} onChangeText={setManager} />
        <Field
          label="Manager phone"
          value={managerPhone}
          onChangeText={setManagerPhone}
          keyboardType="phone-pad"
          error={managerOk ? null : "A manager phone is needed unless the venue is concierge managed"}
        />
        <Field label="Manager title (optional)" value={managerTitle} onChangeText={setManagerTitle} />
      </View>
    </AdminPage>
  );
}
