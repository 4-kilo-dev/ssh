import { useChatSocket } from "@/features/useChatSocket";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Text } from "@/ui/Text";
import { ScrollView } from "react-native";
import { useRouter } from "expo-router";
import { useMutation } from "@tanstack/react-query";
import { pickReceipt } from "@/api/receipt";
import { useEffect, useState } from "react";
import { Alert } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { chatApi } from "@/api/endpoints";
import { keys, useChat } from "@/api/queries";
import type { Conversation, Message } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { ChatThread } from "@/features/ChatThread";
import { useT } from "@/i18n";
import { ErrorView, LoadingView, useErrorMessage } from "@/ui/States";

type ChatData = { conversation: Conversation; messages: Message[] };

export default function ChatScreen() {
  const { id, text } = useLocalSearchParams<{ id: string; text?: string }>();
  const t = useT();
  const { account } = useAuth();
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const chatQ = useChat(id);
  const socket = useChatSocket({
    enabled: !!account && chatQ.isSuccess,
    threadKind: "venue",
    threadId: id,
    onRefresh: () => {
      void chatQ.refetch();
      void queryClient.invalidateQueries({ queryKey: keys.chats });
    },
  });
  const router = useRouter();
  const [open, toggle] = useState(false),
    [price, total] = useState(""),
    [deposit, part] = useState("");
  const upload = useMutation({ mutationFn: pickReceipt, onError: (e) => Alert.alert(e.message) });
  const decide = useMutation({
    mutationFn: ({ decision, lock }: { decision: "accepted" | "declined"; lock?: boolean }) =>
      chatApi.decide(id, decision, lock),
    onSuccess: async () => {
      await chatQ.refetch();
      queryClient.invalidateQueries({ queryKey: keys.chats });
      queryClient.invalidateQueries({ queryKey: ["calendar"] });
    },
    onError: (e) => Alert.alert(e.message),
  });
  function confirm(decision: "accepted" | "declined", lock = false) {
    Alert.alert(
      lock
        ? "Decline and block this event date?"
        : decision === "accepted"
          ? "Accept request?"
          : "Decline request?",
      lock ? "The venue will be marked unavailable on this date." : "The customer will be notified.",
      [{ text: t("cancel") }, { text: t("confirm"), onPress: () => decide.mutate({ decision, lock }) }],
    );
  }
  const [moderationWarning, setModerationWarning] = useState<string | null>(null);

  // Opening a chat marks it read on the server — refresh the list badges.
  useEffect(() => {
    if (chatQ.isSuccess) queryClient.invalidateQueries({ queryKey: keys.chats });
  }, [chatQ.isSuccess, queryClient]);

  if (chatQ.isPending) return <LoadingView />;
  if (chatQ.isError || !chatQ.data) return <ErrorView error={chatQ.error} onRetry={() => chatQ.refetch()} />;

  const { conversation, messages } = chatQ.data;
  const isManager = account?.id === conversation.managerId;
  const title = isManager ? (conversation.customer?.name ?? t("customer")) : (conversation.venue?.name ?? "");

  const onSend = async (content: string, faqId?: string) => {
    try {
      if (upload.isPending) throw Error(t("s_wait_for_the_upload_to_finish"));
      if (price && (!Number.isSafeInteger(+price) || +price <= 0)) throw Error(t("s_check_the_quoted_price"));
      if (deposit && (!Number.isSafeInteger(+deposit) || +deposit < 0 || +deposit > +price))
        throw Error(t("s_check_the_deposit_amount"));
      const message = await chatApi.send(id, content, {
        faqId,
        quotedTotalEtb: price ? +price : undefined,
        quotedDepositEtb: deposit ? +deposit : undefined,
        attachmentUrl: upload.data,
      });
      upload.reset();
      total("");
      part("");
      toggle(false);
      setModerationWarning(message.moderationWarning ?? null);
      queryClient.setQueryData(keys.chat(id), (old: ChatData | undefined) =>
        old ? { ...old, messages: [...old.messages.filter((m) => m.id !== message.id), message] } : old,
      );
      queryClient.invalidateQueries({ queryKey: keys.chats });
      return true;
    } catch (err) {
      Alert.alert(errorMessage(err));
      return false;
    }
  };

  return (
    <>
      <Stack.Screen options={{ title }} />
      <Button
        title={
          open ? "Close event details" : "Event details · " + (conversation.bookingDecision || "Inquiry")
        }
        variant="secondary"
        onPress={() => toggle(!open)}
      />
      {open ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={{ maxHeight: 260 }}
          contentContainerStyle={{ padding: 12, gap: 10 }}
        >
          <Text>
            {conversation.subject} {conversation.eventDate} {conversation.eventStartTime}{" "}
            {conversation.eventEndTime} {conversation.guestCount ? conversation.guestCount + " guests" : ""}
          </Text>
          {chatQ.data.venueContact ? (
            <Text selectable>
              {chatQ.data.venueContact.contactPhone} {chatQ.data.venueContact.contactEmail}
            </Text>
          ) : null}
          {chatQ.data.linkedBookings?.map((b) => (
            <Button
              key={b.id}
              title={"Booking · " + b.status}
              onPress={() => router.push({ pathname: "/booking/[id]", params: { id: b.id } })}
            />
          ))}
          {account?.id === conversation.customerId ? (
            <>
              {conversation.bookingDecision !== "declined" ? (
                <Button
                  title={t("s_choose_hall_and_date")}
                  onPress={() =>
                    router.push({
                      pathname: "/book",
                      params: {
                        venueId: conversation.venueId,
                        inquiryConversationId: id,
                        date: conversation.eventDate || "",
                        guests: String(conversation.guestCount || ""),
                      },
                    })
                  }
                />
              ) : null}
              {chatQ.data.faqs?.map((f) => (
                <Button
                  key={f.id}
                  variant="secondary"
                  title={f.question}
                  onPress={() => void onSend(f.question, f.id)}
                />
              ))}
            </>
          ) : isManager ? (
            <>
              {conversation.bookingDecision === "pending" ? (
                <>
                  <Button title={t("s_accept")} disabled={decide.isPending} onPress={() => confirm("accepted")} />
                  <Button
                    title={t("decline")}
                    variant="secondary"
                    disabled={decide.isPending}
                    onPress={() => confirm("declined")}
                  />
                  {conversation.eventDate ? (
                    <Button
                      title={t("s_decline_and_block_date")}
                      variant="danger"
                      disabled={decide.isPending}
                      onPress={() => confirm("declined", true)}
                    />
                  ) : null}
                </>
              ) : null}
              <Field label={t("s_quote_etb")} keyboardType="number-pad" value={price} onChangeText={total} />
              <Field label={t("s_deposit_etb")} keyboardType="number-pad" value={deposit} onChangeText={part} />
            </>
          ) : null}
          <Button
            title={upload.data ? "Remove attachment" : "Attach image or PDF"}
            variant="secondary"
            loading={upload.isPending}
            onPress={() => (upload.data ? upload.reset() : upload.mutate())}
          />
        </ScrollView>
      ) : null}
      {socket.otherPartyTyping ? <Text variant="caption">{t("s_typing")}</Text> : null}
      <ChatThread
        onTyping={socket.sendTyping}
        messages={messages}
        myId={account?.id}
        initialDraft={text ?? ""}
        moderationWarning={moderationWarning}
        isManagerRole={isManager}
        onSend={onSend}
      />
    </>
  );
}
