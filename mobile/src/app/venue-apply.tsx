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
        throw Error("Enter the venue name, area and manager name.");
      if (!phone) throw Error("Enter a valid Ethiopian phone number.");
      if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) throw Error("Check your email address.");
      for (const k of ["capacity", "startingPriceEtb"])
        if (v[k] && (!Number.isSafeInteger(+v[k]) || +v[k] < 1))
          throw Error("Enter positive whole numbers for capacity and starting price.");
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
      <Stack.Screen options={{ title: "List your venue" }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 64 }}
      >
        {submit.data ? (
          <>
            <Notice tone="success">Application received. Our team will review your information.</Notice>
            {submit.data.application.ticketId ? (
              <Text selectable>Ticket {submit.data.application.ticketId}</Text>
            ) : null}
            <Button title="Done" onPress={() => router.back()} />
          </>
        ) : (
          <>
            <Text variant="heading">Venue type</Text>
            {types.map((t) => (
              <Chip key={t} label={t} selected={type === t} onPress={() => choose(t)} />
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
            <Button title="Submit application" disabled={submit.isPending} onPress={() => submit.mutate()} />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
