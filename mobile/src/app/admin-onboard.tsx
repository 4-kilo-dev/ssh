import { useState } from "react";
import { Share } from "react-native";
import { adminApi, type ManagementMode, type OnboardResult } from "@/api/admin";
import { API_URL } from "@/config";
import { AdminPage, Choices, useAdminAction, adminStyles } from "@/ui/Admin";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Card, Notice } from "@/ui/Layout";
import { Text } from "@/ui/Text";

export default function AdminOnboard() {
  const action = useAdminAction();
  const [name, setName] = useState(""); const [area, setArea] = useState(""); const [type, setType] = useState("");
  const [description, setDescription] = useState(""); const [phone, setPhone] = useState(""); const [email, setEmail] = useState(""); const [policies, setPolicies] = useState("");
  const [mode, setMode] = useState<ManagementMode>("concierge_managed"); const [status, setStatus] = useState<"draft" | "published">("draft");
  const [price, setPrice] = useState("0"); const [depositType, setDepositType] = useState<"percentage" | "fixed">("percentage"); const [deposit, setDeposit] = useState("25");
  const [manager, setManager] = useState(""); const [managerPhone, setManagerPhone] = useState(""); const [managerTitle, setManagerTitle] = useState("");
  const [result, setResult] = useState<OnboardResult | null>(null);
  const numericValid = price.trim() !== "" && deposit.trim() !== "" && Number.isInteger(Number(price)) && Number(price) >= 0 && Number.isInteger(Number(deposit)) && Number(deposit) >= 0 && (depositType !== "percentage" || Number(deposit) <= 100);
  const valid = name.trim() && area.trim() && type.trim() && numericValid && (!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) && (mode === "concierge_managed" || managerPhone.trim().length >= 9);
  return <AdminPage title="Onboard a venue">
    {action.feedback}
    {result ? <Card style={adminStyles.card}><Text variant="heading">{result.venueName} created</Text><Text>The venue is available in the partner directory.</Text>{result.inviteUrl ? <><Notice>Send this private password setup invitation only to the venue manager.</Notice><Button title="Share manager invitation" onPress={() => void Share.share({ message: new URL(result.inviteUrl!, API_URL).toString() }).catch(() => {})} /></> : <Text>No manager password invitation was needed.</Text>}<Button title="Onboard another venue" variant="secondary" onPress={() => { setResult(null); setName(""); setManager(""); setManagerPhone(""); }} /></Card> : <>
      <Card><Text variant="heading">Venue information</Text><Field label="Venue name" value={name} onChangeText={setName} /><Field label="Area / subcity" value={area} onChangeText={setArea} /><Field label="Venue type" value={type} onChangeText={setType} placeholder="Hotel, event hall…" /><Field label="Description" value={description} onChangeText={setDescription} multiline /><Field label="Contact phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" /><Field label="Contact email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" /><Field label="Policies" value={policies} onChangeText={setPolicies} multiline /></Card>
      <Card><Choices label="Management" value={mode} values={["concierge_managed", "co_managed", "self_managed"]} onChange={setMode} /><Choices label="Initial listing status" value={status} values={["draft", "published"]} onChange={setStatus} /><Field label="Starting price (ETB)" value={price} onChangeText={setPrice} keyboardType="number-pad" /><Choices label="Deposit type" value={depositType} values={["percentage", "fixed"]} onChange={setDepositType} /><Field label={depositType === "percentage" ? "Deposit percentage (0–100)" : "Deposit (ETB)"} value={deposit} onChangeText={setDeposit} keyboardType="number-pad" /></Card>
      <Card><Text variant="heading">Lead manager</Text><Text variant="caption">Optional for a concierge-managed venue.</Text><Field label="Manager name" value={manager} onChangeText={setManager} /><Field label="Manager phone" value={managerPhone} onChangeText={setManagerPhone} keyboardType="phone-pad" /><Field label="Manager title" value={managerTitle} onChangeText={setManagerTitle} /></Card>
      <Button title="Create venue" loading={action.busy} disabled={!valid} onPress={() => action.confirm("Create partner venue?", `${name.trim()} will be ${status.replace("_", " ")}. A manager invitation may be issued.`, async () => setResult(await adminApi.onboard({ venueName: name.trim(), area: area.trim(), type: type.trim(), description: description.trim(), contactPhone: phone.trim(), contactEmail: email.trim(), policies: policies.trim(), managementMode: mode, listingStatus: status, startingPriceEtb: Number(price), depositType, depositValue: Number(deposit), managerName: manager.trim() || undefined, managerPhone: managerPhone.trim() || undefined, managerTitle: managerTitle.trim() || undefined })), "Venue created.")} />
    </>}
  </AdminPage>;
}
