import { useT } from "@/i18n";
import { useState } from "react";
import { KeyboardAvoidingView, ScrollView } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { leaveAuthScreen } from "@/features/afterAuth";
import { api } from "@/api/client";
import { Field } from "@/ui/Field";
import { Button } from "@/ui/Button";
import { Notice, layout } from "@/ui/Layout";
import { LoadingView } from "@/ui/States";
export default function Reset() {
  const t = useT();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const { resetPassword } = useAuth(),
    router = useRouter();
  const [password, change] = useState(""),
    [confirm, repeat] = useState("");
  const q = useQuery({
    queryKey: ["validate-reset", token],
    gcTime: 0,
    retry: false,
    queryFn: () =>
      api<{ valid: boolean }>("/api/auth/reset-password?token=" + encodeURIComponent(token || "")),
  });
  const submit = useMutation({
    mutationFn: () => resetPassword("", "", password, token),
    onSuccess: (a) => leaveAuthScreen(router, a),
  });
  return (
    <KeyboardAvoidingView style={layout.screen} behavior="padding">
      <Stack.Screen options={{ title: t("forgotPasswordTitle") }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16 }}>
        {q.isPending ? (
          <LoadingView />
        ) : q.error || !q.data?.valid ? (
          <>
            <Notice tone="danger">{q.error?.message || "Invalid reset link"}</Notice>
            <Button title={t("s_request_a_code")} onPress={() => router.replace("/forgot-password")} />
          </>
        ) : (
          <>
            <Field
              label={t("s_new_password_at_least_8_characters")}
              secureTextEntry
              value={password}
              onChangeText={change}
            />
            <Field label={t("confirmPassword")} secureTextEntry value={confirm} onChangeText={repeat} />
            {confirm && confirm !== password ? <Notice tone="warning">{t("s_passwords_must_match")}</Notice> : null}
            {submit.error ? <Notice tone="danger">{submit.error.message}</Notice> : null}
            <Button
              title={t("forgotPasswordTitle")}
              loading={submit.isPending}
              disabled={password.length < 8 || password !== confirm}
              onPress={() => submit.mutate()}
            />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
