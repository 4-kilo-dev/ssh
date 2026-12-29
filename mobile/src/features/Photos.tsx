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
import { Image } from "react-native";
import { absoluteUrl } from "@/config";
import { pickFile } from "@/api/receipt";
export function Photos({
  path,
  urls,
  onChange,
}: {
  path: string;
  urls: string[];
  onChange?: (urls: string[]) => void;
}) {
  const t = useT();
  const client = useQueryClient();
  const vendor = path.endsWith("/media");
  const action = useMutation({
    mutationFn: async (url?: string) => {
      const body = url ? undefined : await pickFile(false);
      if (!url && !body) return;
      return api<{ media?: string[]; photos?: string[] }>(
        path + (url ? (vendor ? "?url=" : "?photoUrl=") + encodeURIComponent(url) : ""),
        { method: url ? "DELETE" : "POST", body },
      );
    },
    onSuccess: async (data) => {
      if (!data) return;
      onChange?.(data.media ?? data.photos ?? []);
      await client.invalidateQueries({
        predicate: (q) => /venue|vendor|managed|hall/i.test(String(q.queryKey[0])),
      });
    },
  });
  return (
    <Card style={{ gap: 10 }}>
      <Text variant="heading">{t("s_photos")}</Text>
      {urls.map((url) => (
        <View key={url} style={layout.row}>
          <Image source={{ uri: absoluteUrl(url) }} style={{ width: 100, height: 76, borderRadius: 8 }} />
          <Button
            title={t("s_remove")}
            variant="secondary"
            disabled={action.isPending}
            onPress={() =>
              Alert.alert(t("s_remove_photo"), t("s_this_removes_the_photo_from_the_list"), [
                { text: t("cancel") },
                { text: t("s_remove"), style: "destructive", onPress: () => action.mutate(url) },
              ])
            }
          />
        </View>
      ))}
      {action.error ? <Notice tone="danger">{action.error.message}</Notice> : null}
      <Button title={t("s_upload_photo")} loading={action.isPending} onPress={() => action.mutate(undefined)} />
    </Card>
  );
}
