import { useT } from "@/i18n";
import { useState } from "react";
import { View, Alert } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { Field } from "@/ui/Field";
import { Chip } from "@/ui/Chip";
import { Button } from "@/ui/Button";
import { Card, Notice, layout } from "@/ui/Layout";
import { Text } from "@/ui/Text";
import { ErrorView, LoadingView } from "@/ui/States";

export type FAQ = { id: string; question: string; answer: string; isActive: boolean; sortOrder: number };
export function Questions({
  kind,
  id,
  manage = false,
}: {
  kind: "venue" | "vendor";
  id: string;
  manage?: boolean;
}) {
  const t = useT();
  const { account } = useAuth();
  const path = "/api/" + kind + "s/" + encodeURIComponent(id) + "/faqs";
  const client = useQueryClient();
  const q = useQuery({
    queryKey: [path, manage, account?.id],
    queryFn: () => api<{ faqs: FAQ[] }>(path + (manage ? "?manage=true" : "")),
  });
  const [editing, edit] = useState<FAQ>();
  const [question, ask] = useState(""),
    [answer, reply] = useState("");
  function select(item?: FAQ) {
    edit(item);
    ask(item?.question ?? "");
    reply(item?.answer ?? "");
  }
  const save = useMutation({
    mutationFn: ({ item, remove, toggle }: { item?: FAQ; remove?: boolean; toggle?: boolean }) =>
      api(path + (item ? "/" + encodeURIComponent(item.id) : ""), {
        method: remove ? "DELETE" : item ? "PATCH" : "POST",
        body: remove
          ? undefined
          : toggle
            ? { isActive: !item?.isActive }
            : { question: question.trim(), answer: answer.trim() },
      }),
    onSuccess: async () => {
      select();
      await client.invalidateQueries({ queryKey: [path] });
    },
  });
  if (q.isPending) return <LoadingView />;
  if (q.isError) return <ErrorView error={q.error} onRetry={q.refetch} />;
  if (!manage && !q.data.faqs.length) return null;
  return (
    <Card style={{ gap: 12 }}>
      <Text variant="heading">{t("s_frequently_asked_questions")}</Text>
      {q.data.faqs.map((item) => (
        <View key={item.id} style={{ gap: 6 }}>
          <Text variant="label">{item.question}</Text>
          <Text>{item.answer}</Text>
          {manage ? (
            <View style={layout.wrap}>
              <Chip label={t("edit")} selected={editing?.id === item.id} onPress={() => select(item)} />
              <Chip
                label={item.isActive ? "Hide" : "Publish"}
                selected={item.isActive}
                onPress={() => save.mutate({ item, toggle: true })}
              />
              <Chip
                label={t("delete")}
                selected={false}
                onPress={() =>
                  Alert.alert(t("s_delete_question"), item.question, [
                    { text: t("cancel") },
                    {
                      text: t("delete"),
                      style: "destructive",
                      onPress: () => save.mutate({ item, remove: true }),
                    },
                  ])
                }
              />
            </View>
          ) : null}
        </View>
      ))}
      {manage ? (
        <>
          <Field label={t("s_question")} value={question} onChangeText={ask} />
          <Field label={t("s_answer")} multiline value={answer} onChangeText={reply} />
          <Button
            title={editing ? t("s_save_changes") : t("addQuestion")}
            disabled={save.isPending || !question.trim() || !answer.trim()}
            onPress={() => save.mutate({ item: editing })}
          />
          {!question.trim() || !answer.trim() ? <Text variant="caption">{t("questionNeedsBoth")}</Text> : null}
          {editing ? <Button title={t("cancel")} variant="secondary" onPress={() => select()} /> : null}
          {save.error ? <Notice tone="danger">{save.error.message}</Notice> : null}
        </>
      ) : null}
    </Card>
  );
}
