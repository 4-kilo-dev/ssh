import { useT } from "@/i18n";
import { KeyboardAvoidingView, ScrollView } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { partnerApi, type VendorProfileInput } from "@/api/partner";
import { useMyVendors } from "@/api/queries";
import { VendorProfileForm } from "@/features/VendorProfileForm";
import { work } from "@/ui/Work";
import { Notice, layout } from "@/ui/Layout";
import { EmptyState, ErrorView, LoadingView, useErrorMessage } from "@/ui/States";

export default function VendorProfile() {
  const t = useT();
  const {vendorId} = useLocalSearchParams<{vendorId: string}>();
  const mine = useMyVendors();
  const client = useQueryClient();
  const errorMessage = useErrorMessage();
  const vendor = mine.data?.find(v => v.id === vendorId);
  const save = useMutation({mutationFn: (input: VendorProfileInput) => partnerApi.updateVendor(vendorId, input), onSuccess: async () => { await Promise.all([client.invalidateQueries({queryKey: ["myVendors"]}), client.invalidateQueries({queryKey: ["vendors"]}), client.invalidateQueries({queryKey: ["vendor", vendorId]}), client.invalidateQueries({queryKey: ["vendorKpis", vendorId]})]); }});
  return <KeyboardAvoidingView behavior="padding" style={layout.screen}><Stack.Screen options={{title: t("s_business_profile")}} />
    {mine.isPending ? <LoadingView /> : mine.isError ? <ErrorView error={mine.error} onRetry={() => mine.refetch()} /> : !vendor ? <EmptyState icon="storefront-outline" title={t("s_business_not_found")} /> :
    <ScrollView contentContainerStyle={work.content} keyboardShouldPersistTaps="handled">
      {save.isError ? <Notice tone="danger">{errorMessage(save.error)}</Notice> : null}
      {save.isSuccess ? <Notice tone="success">{t("s_business_profile_saved")}</Notice> : null}
      <VendorProfileForm key={vendor.id} initial={vendor} busy={save.isPending} onSubmit={input => save.mutate(input)} />
    </ScrollView>}
  </KeyboardAvoidingView>;
}
