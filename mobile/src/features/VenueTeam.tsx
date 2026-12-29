import { useT } from "@/i18n";
import { useState } from "react";
import { Alert, Share, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { partnerApi, type MemberRole, type VenueStaff } from "@/api/partner";
import { useAuth } from "@/auth/AuthProvider";
import { absoluteUrl } from "@/config";
import { Panel } from "./PartnerControls";
import { space } from "@/theme";
import { Button } from "@/ui/Button";
import { Chip } from "@/ui/Chip";
import { Field } from "@/ui/Field";
import { Card, Notice, layout } from "@/ui/Layout";
import { ErrorView, LoadingView, useErrorMessage } from "@/ui/States";
import { Text } from "@/ui/Text";

export function VenueTeam({venueId, canOwn}: {venueId: string; canOwn: boolean}) {
  const t = useT();
  const {account} = useAuth();
  const client = useQueryClient();
  const errorMessage = useErrorMessage();
  const query = useQuery({queryKey: ["venueStaff", account?.id, venueId], queryFn: () => partnerApi.staff(venueId)});
  const [editing, setEditing] = useState<VenueStaff | "new" | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const invalidate = async () => {await Promise.all([client.invalidateQueries({queryKey: ["venueStaff"]}), client.invalidateQueries({queryKey: ["managedVenues"]})]);};
  const action = useMutation({mutationFn: async ({member, kind}: {member: VenueStaff; kind: "invite" | "remove" | "toggle"}) => {
    if (kind === "invite") {const result = await partnerApi.inviteStaff(venueId, member.accountId); setInviteUrl(absoluteUrl(result.inviteUrl));}
    else if (kind === "remove") await partnerApi.removeStaff(venueId, member.accountId);
    else await partnerApi.updateStaff(venueId, {staffAccountId: member.accountId, isActive: !member.isActive});
  }, onSuccess: invalidate});
  const confirm = (member: VenueStaff, kind: "remove" | "toggle") => Alert.alert(kind === "remove" ? "Remove team member?" : member.isActive ? "Deactivate team member?" : "Activate team member?", member.name, [{text: t("cancel"), style: "cancel"}, {text: t("s_continue"), style: kind === "remove" ? "destructive" : "default", onPress: () => action.mutate({member, kind})}]);
  return <Panel title={t("s_venue_team")}>
    {canOwn ? <Button title={t("s_add_team_member")} icon="person-add-outline" compact onPress={() => setEditing("new")} /> : <Notice>{t("s_team_changes_require_owner_access")}</Notice>}
    {query.isPending ? <LoadingView /> : query.isError ? <ErrorView error={query.error} onRetry={() => query.refetch()} /> : query.data.map(member => <Card key={member.accountId} style={{gap: space.sm}}>
      <Text variant="label">{member.name}{member.isPrimaryOwner ? " · Primary owner" : ""}</Text>
      <Text>{member.role} · {member.isActive ? "Active" : "Inactive"}</Text><Text variant="caption">{member.phone}{member.title ? ` · ${member.title}` : ""}</Text>
      {canOwn && !member.isPrimaryOwner && member.accountId !== account?.id ? <View style={layout.wrap}>
        <Button title={t("s_edit_role")} compact variant="secondary" onPress={() => setEditing(member)} />
        <Button title={member.isActive ? "Deactivate" : "Activate"} compact variant="secondary" disabled={action.isPending} onPress={() => confirm(member, "toggle")} />
        <Button title={t("s_password_setup_link")} compact variant="ghost" disabled={action.isPending} onPress={() => action.mutate({member, kind: "invite"})} />
        <Button title={t("s_remove")} compact variant="danger" disabled={action.isPending} onPress={() => confirm(member, "remove")} />
      </View> : null}
    </Card>)}
    {action.isError ? <Notice tone="danger">{errorMessage(action.error)}</Notice> : null}
    {inviteUrl ? <Card style={{gap: space.sm}}><Text variant="label">{t("s_password_setup_link")}</Text><Text selectable>{inviteUrl}</Text><Text variant="caption">{t("s_share_this_private_link_only_with_th")}</Text><Button title={t("s_share_invitation")} variant="secondary" onPress={() => Share.share({message: inviteUrl}).catch(() => Alert.alert(t("s_could_not_open_sharing")))} /><Button title={t("s_dismiss")} variant="ghost" onPress={() => setInviteUrl(null)} /></Card> : null}
    {editing && canOwn ? <StaffForm key={editing === "new" ? "new" : editing.accountId} venueId={venueId} initial={editing === "new" ? undefined : editing} onCancel={() => setEditing(null)} onSaved={async member => {setEditing(null); if (member?.inviteUrl) setInviteUrl(absoluteUrl(member.inviteUrl)); await invalidate();}} /> : null}
  </Panel>;
}

function StaffForm({venueId, initial, onCancel, onSaved}: {venueId: string; initial?: VenueStaff; onCancel: () => void; onSaved: (member?: VenueStaff) => Promise<void>}) {
  const t = useT();
  const [name, setName] = useState(initial?.name ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [role, setRole] = useState<MemberRole>(initial?.role ?? "receptionist");
  const [error, setError] = useState<string | null>(null);
  const errorMessage = useErrorMessage();
  const save = useMutation({mutationFn: async () => {
    if (initial) {await partnerApi.updateStaff(venueId, {staffAccountId: initial.accountId, role, title: title.trim()}); return undefined;}
    return (await partnerApi.addStaff(venueId, {name: name.trim(), phone: phone.trim(), title: title.trim(), role})).member;
  }, onSuccess: onSaved});
  const submit = () => {if (!initial && (!name.trim() || !phone.trim())) {setError(t("s_enter_the_team_member_s_name_and_pho")); return;} setError(null); save.mutate();};
  return <Card style={{gap: space.sm}}><Text variant="heading">{initial ? "Edit team access" : "New team member"}</Text>
    {!initial ? <><Field label={t("s_name")} value={name} onChangeText={setName} /><Field label={t("s_phone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" /></> : <Text>{initial.name}</Text>}
    <Field label={t("s_job_title_optional")} value={title} onChangeText={setTitle} />
    <View style={layout.wrap}>{(["receptionist", "manager", "owner"] as const).map(r => <Chip key={r} label={r} selected={role === r} onPress={() => setRole(r)} />)}</View>
    <Text variant="caption">{t("s_receptionists_view_schedules_manager")}</Text>
    {error || save.isError ? <Notice tone="danger">{error ?? errorMessage(save.error)}</Notice> : null}
    <Button title={t("s_save_team_member")} loading={save.isPending} onPress={submit} /><Button title={t("cancel")} variant="ghost" disabled={save.isPending} onPress={onCancel} />
  </Card>;
}
