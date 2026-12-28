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
      <Stack.Screen options={{ title: "Reset password" }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16 }}>
        {q.isPending ? (
          <LoadingView />
        ) : q.error || !q.data?.valid ? (
          <>
            <Notice tone="danger">{q.error?.message || "Invalid reset link"}</Notice>
            <Button title="Request a code" onPress={() => router.replace("/forgot-password")} />
          </>
        ) : (
          <>
            <Field
              label="New password (at least 8 characters)"
              secureTextEntry
              value={password}
              onChangeText={change}
            />
            <Field label="Confirm password" secureTextEntry value={confirm} onChangeText={repeat} />
            {confirm && confirm !== password ? <Notice tone="warning">Passwords must match</Notice> : null}
            {submit.error ? <Notice tone="danger">{submit.error.message}</Notice> : null}
            <Button
              title="Reset password"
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
