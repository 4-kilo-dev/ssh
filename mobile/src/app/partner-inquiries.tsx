import { useState } from "react";
import { Alert, RefreshControl, ScrollView, View } from "react-native";
import { Stack, useRouter, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { partnerApi, type PartnerInquiry } from "@/api/partner";
import { usePullRefresh } from "@/api/queries";
import { useAuth } from "@/auth/AuthProvider";
import { partnerContent, readable } from "@/features/PartnerControls";
import { colors, space } from "@/theme";
import { Button } from "@/ui/Button";
import { Chip } from "@/ui/Chip";
import { Field } from "@/ui/Field";
import { Card, Notice, layout } from "@/ui/Layout";
import { EmptyState, ErrorView, LoadingView, useErrorMessage } from "@/ui/States";
import { Text } from "@/ui/Text";
import { callPhone } from "@/utils/links";

export default function PartnerInquiries() {
  const { vendorId } = useLocalSearchParams<{ vendorId?: string }>();
  const { account } = useAuth();
  const [filter, setFilter] = useState<"all" | PartnerInquiry["status"]>("new");
  const query = useQuery({
    queryKey: ["partnerInquiries", account?.id, vendorId],
    queryFn: () => partnerApi.inquiries(vendorId),
    enabled: Boolean(account),
  });
  const { refreshing, onRefresh } = usePullRefresh(query.refetch);
  if (!account) return <EmptyState icon="person-outline" title="Sign in to view inquiries" />;
  return (
    <View style={layout.screen}>
      <Stack.Screen options={{ title: "Customer inquiries" }} />
      <ScrollView
        contentContainerStyle={partnerContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.teal} />
        }
        keyboardShouldPersistTaps="handled"
      >
        <View style={layout.wrap}>
          {(["all", "new", "responded", "confirmed", "declined"] as const).map((status) => (
            <Chip
              key={status}
              label={`${readable(status)}${status === "all" ? "" : ` (${query.data?.filter((i) => i.status === status).length ?? 0})`}`}
              selected={filter === status}
              onPress={() => setFilter(status)}
            />
          ))}
        </View>
        {query.isPending ? (
          <LoadingView />
        ) : query.isError ? (
          <ErrorView error={query.error} onRetry={() => query.refetch()} />
        ) : (
          <>
            {query.data.filter((i) => filter === "all" || i.status === filter).length === 0 ? (
              <EmptyState
                icon="chatbubbles-outline"
                title="No inquiries here"
                body="Customer inquiries will appear here when someone contacts your business."
              />
            ) : null}
            {query.data
              .filter((i) => filter === "all" || i.status === filter)
              .map((item) => (
                <InquiryCard
                  key={item.id}
                  item={item}
                  canRespond={
                    account.role === "vendor" ||
                    account.role === "super_admin" ||
                    account.role === "ops_admin"
                  }
                />
              ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function InquiryCard({ item, canRespond }: { item: PartnerInquiry; canRespond: boolean }) {
  const client = useQueryClient();
  const errorMessage = useErrorMessage();
  const [expanded, setExpanded] = useState(false);
  const router = useRouter();
  const [response, setResponse] = useState(item.response ?? "");
  const [validation, setValidation] = useState<string | null>(null);
  const update = useMutation({
    mutationFn: (status: Exclude<PartnerInquiry["status"], "new">) =>
      partnerApi.respond(item.id, status, response.trim()),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["partnerInquiries"] }),
        client.invalidateQueries({ queryKey: ["vendorKpis"] }),
        client.invalidateQueries({ queryKey: ["customerVendorInquiries"] }),
      ]);
    },
  });
  const send = (status: Exclude<PartnerInquiry["status"], "new">) => {
    if (status !== "declined" && !response.trim()) {
      setValidation("Write a response before updating this inquiry.");
      return;
    }
    setValidation(null);
    if (status === "declined")
      Alert.alert("Decline inquiry?", "The customer will be notified of your decision.", [
        { text: "Keep inquiry", style: "cancel" },
        { text: "Decline", style: "destructive", onPress: () => update.mutate(status) },
      ]);
    else update.mutate(status);
  };
  return (
    <Card style={{ gap: space.sm }}>
      <Text variant="heading">{item.customerName}</Text>
      <Text variant="caption">
        {item.vendorName} · {readable(item.status)}
      </Text>
      <Text>{item.eventDate ? `Event date: ${item.eventDate}` : "Event date not specified"}</Text>
      <Text>{item.detail}</Text>
      <Button
        title="Open conversation"
        onPress={() => router.push({ pathname: "/vendor-inquiry/[id]", params: { id: item.id } })}
      />
      {item.response ? <Notice>{item.response}</Notice> : null}
      {item.customerPhone ? (
        <Button
          title="Call customer"
          icon="call-outline"
          compact
          variant="secondary"
          onPress={() => callPhone(item.customerPhone!, "Could not open the phone app.")}
        />
      ) : null}
      {canRespond ? (
        <Button
          title={expanded ? "Close response" : "Respond or update status"}
          variant="ghost"
          onPress={() => {
            setExpanded(!expanded);
            setResponse(item.response ?? "");
          }}
        />
      ) : null}
      {expanded ? (
        <>
          <Field
            label="Your response"
            value={response}
            onChangeText={setResponse}
            multiline
            maxLength={4000}
          />
          {validation || update.isError ? (
            <Notice tone="danger">{validation ?? errorMessage(update.error)}</Notice>
          ) : null}
          {update.isSuccess ? <Notice tone="success">The customer has been notified.</Notice> : null}
          <View style={layout.wrap}>
            <Button
              title="Send response"
              compact
              loading={update.isPending && update.variables === "responded"}
              disabled={update.isPending}
              onPress={() => send("responded")}
            />
            <Button
              title="Confirm event"
              compact
              variant="secondary"
              disabled={update.isPending}
              onPress={() => send("confirmed")}
            />
            <Button
              title="Decline"
              compact
              variant="danger"
              disabled={update.isPending}
              onPress={() => send("declined")}
            />
          </View>
        </>
      ) : null}
    </Card>
  );
}
