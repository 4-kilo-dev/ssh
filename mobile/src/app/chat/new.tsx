import { Field } from "@/ui/Field";
import { Button } from "@/ui/Button";
import { ScrollView } from "react-native";
import { useRef, useState } from "react";
import { Alert } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { chatApi } from "@/api/endpoints";
import { keys, useVenue } from "@/api/queries";
import { useAuth } from "@/auth/AuthProvider";
import { ChatThread } from "@/features/ChatThread";
import { useAfterSignIn } from "@/features/useAfterSignIn";
import { useT } from "@/i18n";
import { useErrorMessage } from "@/ui/States";

/**
 * First message to a venue. Guests can type first; Sign in opens on Send and
 * the message goes out right after. Creates a separate event thread.
 */
export default function NewChatScreen() {
  const { venueId, text } = useLocalSearchParams<{ venueId: string; text?: string }>();
  const t = useT();
  const router = useRouter();
  const { account } = useAuth();
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const venueQ = useVenue(venueId);
  const [sending, setSending] = useState(false);
  const [expanded, toggle] = useState(false);
  const [event, set] = useState<Record<string, string>>({});
  const pendingText = useRef("");

  const deliver = async () => {
    const content = pendingText.current;
    if (!content) return;
    setSending(true);
    try {
      if (
        event.eventDate &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(event.eventDate) ||
          !Number.isFinite(Date.parse(event.eventDate)) ||
          new Date(event.eventDate).toISOString().slice(0, 10) !== event.eventDate)
      )
        throw Error(t("s_check_the_event_date"));
      if (event.guestCount && (!Number.isSafeInteger(+event.guestCount) || +event.guestCount < 1))
        throw Error(t("s_check_the_guest_count"));
      for (const time of [event.eventStartTime, event.eventEndTime])
        if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error(t("s_use_24_hour_time_hh_mm"));
      const conversationId = (
        await chatApi.start(venueId, content, {
          ...event,
          guestCount: event.guestCount ? +event.guestCount : undefined,
        })
      ).id;
      pendingText.current = "";
      queryClient.invalidateQueries({ queryKey: keys.chats });
      router.replace(`/chat/${conversationId}`);
    } catch (err) {
      Alert.alert(errorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const deliverWhenSignedIn = useAfterSignIn(deliver);

  return (
    <>
      <Stack.Screen options={{ title: venueQ.data?.venue.name ?? "" }} />
      <Button
        variant="secondary"
        title={expanded ? "Hide event details" : "Event details"}
        onPress={() => toggle(!expanded)}
      />
      {expanded ? (
        <ScrollView style={{ maxHeight: 220 }} contentContainerStyle={{ padding: 12, gap: 8 }}>
          {Object.entries({
            subject: "Subject",
            eventDate: "Date (YYYY-MM-DD)",
            eventStartTime: "Start (HH:MM)",
            eventEndTime: "End (HH:MM)",
            guestCount: "Guests",
          }).map(([k, label]) => (
            <Field
              key={k}
              label={label}
              value={event[k] || ""}
              onChangeText={(s) => set((old) => ({ ...old, [k]: s }))}
            />
          ))}
        </ScrollView>
      ) : null}
      <ChatThread
        messages={[]}
        myId={account?.id}
        initialDraft={text ?? ""}
        hint={t("startChatHint")}
        sending={sending}
        onSend={(content) => {
          pendingText.current = content;
          deliverWhenSignedIn();
          // Keep the text in the box until it is really sent.
          return false;
        }}
      />
    </>
  );
}
