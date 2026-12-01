import { KeyboardAvoidingView, ScrollView } from "react-native";
import { Stack, useRouter } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { partnerApi } from "@/api/partner";
import { useAuth } from "@/auth/AuthProvider";
import { VendorProfileForm } from "@/features/VendorProfileForm";
import { partnerContent } from "@/features/PartnerControls";
import { Button } from "@/ui/Button";
import { Notice, layout } from "@/ui/Layout";
import { EmptyState, useErrorMessage } from "@/ui/States";

export default function VendorApply() {
  const auth = useAuth();
  const router = useRouter();
  const client = useQueryClient();
  const errorMessage = useErrorMessage();
  const apply = useMutation({mutationFn: partnerApi.apply, onSuccess: async () => { await Promise.all([client.invalidateQueries({queryKey: ["myVendors"]}), auth.refreshAccount()]); }});
  return <KeyboardAvoidingView behavior="padding" style={layout.screen}><Stack.Screen options={{title: "Vendor application"}} />
    {!auth.account ? <EmptyState icon="person-outline" title="Sign in to apply" actionLabel="Sign in" onAction={() => router.push("/sign-in")} /> :
    <ScrollView contentContainerStyle={partnerContent} keyboardShouldPersistTaps="handled">
      {apply.isSuccess ? <><Notice tone="success">Your application has been submitted for review. Your business will appear publicly after approval.</Notice><Button title="View my application" onPress={() => router.replace({pathname: "/vendor-profile", params: {vendorId: apply.data.id}})} /></> : <>
        <Notice>Describe your business and services. Verification and approval are handled by the review team.</Notice>
        {apply.isError ? <Notice tone="danger">{errorMessage(apply.error)}</Notice> : null}
        <VendorProfileForm busy={apply.isPending} onSubmit={input => apply.mutate(input)} />
      </>}
    </ScrollView>}
  </KeyboardAvoidingView>;
}
