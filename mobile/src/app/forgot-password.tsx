import { useState } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { authApi } from "@/api/endpoints";
import { useAuth } from "@/auth/AuthProvider";
import { leaveAuthScreen } from "@/features/afterAuth";
import { SheetHeader } from "@/features/SheetHeader";
import { useT } from "@/i18n";
import { space } from "@/theme";
import { Button } from "@/ui/Button";
import { Field, FieldButton } from "@/ui/Field";
import { Notice, layout } from "@/ui/Layout";
import { useErrorMessage } from "@/ui/States";
import { normalizeEthiopianPhone } from "@/utils/phone";

export default function ForgotPassword() {
  const t = useT();
  const router = useRouter();
  const { resetPassword } = useAuth();
  const errorMessage = useErrorMessage();

  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const sendCode = async () => {
    setError(null);
    setNotice(null);
    const normalized = normalizeEthiopianPhone(phone);
    if (!normalized) {
      setError(t("invalidPhone"));
      return;
    }

    setBusy(true);
    try {
      const res = await authApi.forgotPassword(normalized);
      setNotice(res.message);
      setStep("code");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async () => {
    setError(null);
    const normalized = normalizeEthiopianPhone(phone);
    if (!normalized) {
      setError(t("invalidPhone"));
      return;
    }
    const cleanCode = code.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setError(t("resetCodeInvalid"));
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
      const account = await resetPassword(normalized, cleanCode, newPassword);
      leaveAuthScreen(router, account);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={layout.screen}>
      <SheetHeader title={t("forgotPasswordTitle")} subtitle={t("forgotPasswordBody")} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {notice ? <Notice tone="info">{notice}</Notice> : null}

        {step === "phone" ? (
          <>
            <Field
              label={t("phone")}
              value={phone}
              onChangeText={setPhone}
              placeholder={t("phonePlaceholder")}
              keyboardType="phone-pad"
              autoComplete="tel"
              textContentType="telephoneNumber"
              onSubmitEditing={sendCode}
              autoFocus
            />
            {error ? <Notice tone="danger">{error}</Notice> : null}
            <View style={styles.actions}>
              <Button
                title={busy ? t("sendingCode") : t("sendResetCode")}
                loading={busy}
                onPress={sendCode}
              />
            </View>
          </>
        ) : (
          <>
            <Field
              label={t("resetCodeLabel")}
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
              keyboardType="number-pad"
              placeholder="123456"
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
              onSubmitEditing={submitReset}
            />
            {error ? <Notice tone="danger">{error}</Notice> : null}
            <View style={styles.actions}>
              <Button
                title={busy ? t("saving") : t("resetPasswordButton")}
                loading={busy}
                onPress={submitReset}
              />
              <Button
                title={t("resendCode")}
                variant="secondary"
                disabled={busy}
                onPress={sendCode}
              />
            </View>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, paddingBottom: space.xxl },
  actions: { gap: space.sm, marginTop: space.md },
});
