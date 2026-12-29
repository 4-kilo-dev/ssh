import { useState, type ReactNode } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { Redirect } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { colors, space } from "@/theme";
import { HOME, sideOf } from "@/utils/roles";
import { Button } from "./Button";
import { Chip } from "./Chip";
import { Field } from "./Field";
import { layout, Notice } from "./Layout";
import { useErrorMessage } from "./States";
import { Text } from "./Text";
import { label } from "./Work";
import { WorkPage, type QueryState } from "./WorkPage";

export const adminKeys = (key: string, extra?: unknown) => ["admin", key, ...(extra === undefined ? [] : [extra])];
export const human = label;
export const when = (value?: string | null) =>
  value ? new Date(value).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
export function useSuperAdmin() {
  return useAuth().account?.role === "super_admin";
}

/** Admin screen frame: the shared work frame plus the admin access checks. */
export function AdminPage({
  title, children, query, tab, superOnly, footer,
}: {
  title: string; children: ReactNode; query?: QueryState; tab?: boolean; superOnly?: boolean; footer?: ReactNode;
}) {
  const { account } = useAuth();
  const side = sideOf(account);
  if (side !== "admin") return <Redirect href={HOME[side]} />;
  const blocked = superOnly && account?.role !== "super_admin";
  return (
    <WorkPage
      title={title}
      tab={tab}
      query={query}
      footer={blocked ? undefined : footer}
      notice={blocked ? <Notice tone="warning">This area needs Super Admin access.</Notice> : undefined}
    >
      {children}
    </WorkPage>
  );
}

/** One-of-many choice shown as chips. */
export function Choices<T extends string>({
  label: name, value, values, onChange, disabled, format = human,
}: {
  label: string; value: T; values: readonly T[]; onChange: (value: T) => void; disabled?: boolean; format?: (value: T) => string;
}) {
  return (
    <View style={styles.choices}>
      <Text variant="label">{name}</Text>
      <View style={layout.wrap}>
        {values.map((item) => (
          <Chip key={item} label={format(item)} selected={item === value} onPress={() => onChange(item)} disabled={disabled} />
        ))}
      </View>
    </View>
  );
}

/**
 * Runs an admin action with a confirmation, refreshes all data afterwards and
 * shows the outcome as a notice.
 */
export function useAdminAction() {
  const cache = useQueryClient();
  const errorMessage = useErrorMessage();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ success: boolean; message: string } | null>(null);
  async function run(task: () => Promise<unknown>, message = "Changes saved.") {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await task();
      await cache.invalidateQueries();
      setFeedback({ success: true, message });
    } catch (error) {
      setFeedback({ success: false, message: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  function confirm(title: string, body: string, task: () => Promise<unknown>, message?: string) {
    if (busy) return;
    Alert.alert(title, body, [
      { text: "Cancel", style: "cancel" },
      { text: "Confirm", onPress: () => void run(task, message) },
    ]);
  }
  return {
    busy,
    run,
    confirm,
    feedback: feedback ? <Notice tone={feedback.success ? "success" : "danger"}>{feedback.message}</Notice> : null,
  };
}

/**
 * An action that needs a written reason (reject, request changes). The reason
 * box only appears after the person chooses the action.
 */
export function ReasonAction({
  title, fieldLabel, placeholder, busy, danger, onSubmit, initial = "",
}: {
  title: string; fieldLabel: string; placeholder?: string; busy?: boolean; danger?: boolean;
  onSubmit: (reason: string) => void; initial?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(initial);
  if (!open) {
    return <Button title={title} variant={danger ? "danger" : "secondary"} disabled={busy} onPress={() => setOpen(true)} />;
  }
  return (
    <View style={styles.reason}>
      <Field label={fieldLabel} value={reason} onChangeText={setReason} placeholder={placeholder} multiline autoFocus />
      <View style={layout.row}>
        <Button title="Cancel" variant="ghost" compact onPress={() => setOpen(false)} style={layout.flex} />
        <Button
          title={title}
          variant={danger ? "danger" : "primary"}
          compact
          disabled={busy || !reason.trim()}
          onPress={() => onSubmit(reason.trim())}
          style={layout.flex}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  choices: { gap: space.sm },
  reason: { gap: space.xs, padding: space.md, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
});
