import { useLocalSearchParams } from "expo-router";
import { Questions } from "@/features/Questions";
import { useT } from "@/i18n";
import { Text } from "@/ui/Text";
import { WorkPage } from "@/ui/WorkPage";

/** Edit the questions and answers shown on a venue's or vendor's public page. */
export default function FaqEditor() {
  const t = useT();
  const { kind, id } = useLocalSearchParams<{ kind: "venue" | "vendor"; id: string }>();
  return (
    <WorkPage title={t("customerQuestions")}>
      <Text variant="caption">{t("customerQuestionsHint")}</Text>
      {kind && id ? <Questions key={id} kind={kind} id={id} manage /> : null}
    </WorkPage>
  );
}
