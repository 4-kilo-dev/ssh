import { useState } from "react";
import { Alert, KeyboardAvoidingView, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/auth/AuthProvider";
import { SheetHeader } from "@/features/SheetHeader";
import { useT } from "@/i18n";
import { space } from "@/theme";
import { Button } from "@/ui/Button";
import { Field, FieldButton } from "@/ui/Field";
import { Notice, layout } from "@/ui/Layout";
import { useErrorMessage } from "@/ui/States";

export default function ChangePassword() {
  const t = useT();
  const router = useRouter();
  const { changePassword } = useAuth();
  const errorMessage = useErrorMessage();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    if (!currentPassword) {
      setError(t("requiredField"));
      return;
    }
    if (newPassword.length < 8) {
      setError(t("passwordTooShort"));
      return;
    }
    if (newPassword !== confirm) {
      setError(t("passwordsDontMatch"));
      return;
    }

    setBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
      Alert.alert(t("saved"), t("passwordUpdated"), [
        { text: t("close"), onPress: () => router.back() },
      ]);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={layout.screen}>
      <SheetHeader title={t("changePasswordTitle")} subtitle={t("changePasswordBody")} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Field
          label={t("currentPassword")}
          value={currentPassword}
          onChangeText={setCurrentPassword}
          secureTextEntry={!showPassword}
          autoComplete="current-password"
          textContentType="password"
          autoFocus
        />
        <Field
          label={t("newPassword")}
          value={newPassword}
          onChangeText={setNewPassword}
          secureTextEntry={!showPassword}
          autoComplete="new-password"
          textContentType="newPassword"
          hint={t("passwordHint")}
          right={
            <FieldButton
              label={showPassword ? t("hidePassword") : t("showPassword")}
              onPress={() => setShowPassword((s) => !s)}
            />
          }
        />
        <Field
          label={t("confirmPassword")}
          value={confirm}
          onChangeText={setConfirm}
          secureTextEntry={!showPassword}
          textContentType="newPassword"
          onSubmitEditing={submit}
        />
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <View style={styles.actions}>
          <Button
            title={busy ? t("saving") : t("changePasswordButton")}
            loading={busy}
            onPress={submit}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, paddingBottom: space.xxl },
  actions: { gap: space.sm, marginTop: space.md },
});
