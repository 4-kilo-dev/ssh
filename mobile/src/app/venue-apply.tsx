import { useT } from "@/i18n";
import { useState } from "react";
import { ScrollView, KeyboardAvoidingView, Platform } from "react-native";
import { Stack, useRouter } from "expo-router";
import { useMutation } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { normalizeEthiopianPhone } from "@/utils/phone";
import { Field } from "@/ui/Field";
import { Chip } from "@/ui/Chip";
import { Button } from "@/ui/Button";
import { Notice, layout } from "@/ui/Layout";
import { Text } from "@/ui/Text";

const fields = {
  venueName: "Venue name *",
  area: "Area in Addis Ababa *",
  managerName: "Manager full name *",
  phone: "Phone *",
  email: "Email",
  capacity: "Maximum guests",
  startingPriceEtb: "Starting price (ETB)",
  description: "Description",
  notes: "Additional notes",
};
const types = ["Wedding hall", "Hotel ballroom", "Garden venue", "Conference space"];

export default function Apply() {
  const t = useT();
  const router = useRouter();
  const { account } = useAuth();
  const [type, choose] = useState(types[0]);
  const [values, set] = useState<Record<string, string>>({
    managerName: account?.name ?? "",
    phone: account?.phone ?? "",
  });
  const submit = useMutation({
    mutationFn: async () => {
      const v = Object.fromEntries(Object.entries(values).map(([k, s]) => [k, s.trim()]));
      const phone = normalizeEthiopianPhone(v.phone || "");
      if (!v.venueName || !v.area || !v.managerName)
        throw Error(t("s_enter_the_venue_name_area_and_manage"));
      if (!phone) throw Error(t("s_enter_a_valid_ethiopian_phone_number"));
      if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) throw Error(t("s_check_your_email_address"));
      for (const k of ["capacity", "startingPriceEtb"])
        if (v[k] && (!Number.isSafeInteger(+v[k]) || +v[k] < 1))
          throw Error(t("s_enter_positive_whole_numbers_for_cap"));
      return api<{ application: { ticketId: string | null } }>("/api/venues/apply", {
        method: "POST",
        body: {
          ...v,
          type,
          phone,
          capacity: v.capacity ? +v.capacity : undefined,
          startingPriceEtb: v.startingPriceEtb ? +v.startingPriceEtb : undefined,
        },
      });
    },
  });
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={layout.screen}>
      <Stack.Screen options={{ title: t("s_list_your_venue") }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 64 }}
      >
        {submit.data ? (
          <>
            <Notice tone="success">{t("s_application_received_our_team_will_r")}</Notice>
            {submit.data.application.ticketId ? (
              <Text selectable>Ticket {submit.data.application.ticketId}</Text>
            ) : null}
            <Button title={t("s_done")} onPress={() => router.back()} />
          </>
        ) : (
          <>
            <Text variant="heading">{t("s_venue_type")}</Text>
            {types.map((vt) => (
              <Chip key={vt} label={vt} selected={type === vt} onPress={() => choose(vt)} />
            ))}
            {Object.entries(fields).map(([k, label]) => (
              <Field
                key={k}
                label={label}
                value={values[k] || ""}
                keyboardType={
                  k === "phone"
                    ? "phone-pad"
                    : k === "email"
                      ? "email-address"
                      : ["capacity", "startingPriceEtb"].includes(k)
                        ? "number-pad"
                        : "default"
                }
                multiline={["notes", "description"].includes(k)}
                onChangeText={(text) => set((prev) => ({ ...prev, [k]: text }))}
              />
            ))}
            {submit.error ? <Notice tone="danger">{submit.error.message}</Notice> : null}
            <Button title={t("s_submit_application")} disabled={submit.isPending} onPress={() => submit.mutate()} />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
