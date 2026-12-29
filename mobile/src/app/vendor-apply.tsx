import { useT } from "@/i18n";
import { KeyboardAvoidingView, ScrollView } from "react-native";
import { Stack, useRouter } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { partnerApi } from "@/api/partner";
import { useAuth } from "@/auth/AuthProvider";
import { VendorProfileForm } from "@/features/VendorProfileForm";
import { work } from "@/ui/Work";
import { Button } from "@/ui/Button";
import { Notice, layout } from "@/ui/Layout";
import { EmptyState, useErrorMessage } from "@/ui/States";

export default function VendorApply() {
  const t = useT();
  const auth = useAuth();
  const router = useRouter();
  const client = useQueryClient();
  const errorMessage = useErrorMessage();
  const apply = useMutation({mutationFn: partnerApi.apply, onSuccess: async () => { await Promise.all([client.invalidateQueries({queryKey: ["myVendors"]}), auth.refreshAccount()]); }});
  return <KeyboardAvoidingView behavior="padding" style={layout.screen}><Stack.Screen options={{title: t("s_vendor_application")}} />
    {!auth.account ? <EmptyState icon="person-outline" title={t("s_sign_in_to_apply")} actionLabel={t("signIn")} onAction={() => router.push("/sign-in")} /> :
    <ScrollView contentContainerStyle={work.content} keyboardShouldPersistTaps="handled">
      {apply.isSuccess ? <><Notice tone="success">{t("s_your_application_has_been_submitted")}</Notice><Button title={t("s_view_my_application")} onPress={() => router.replace({pathname: "/vendor-profile", params: {vendorId: apply.data.id}})} /></> : <>
        <Notice>{t("s_describe_your_business_and_services")}</Notice>
        {apply.isError ? <Notice tone="danger">{errorMessage(apply.error)}</Notice> : null}
        <VendorProfileForm busy={apply.isPending} onSubmit={input => apply.mutate(input)} />
      </>}
    </ScrollView>}
  </KeyboardAvoidingView>;
}
