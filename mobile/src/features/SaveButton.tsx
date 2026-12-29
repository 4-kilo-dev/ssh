import { useT } from "@/i18n";
import { Alert } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { customerApi } from "@/api/customer";
import { useAuth } from "@/auth/AuthProvider";
import { useAfterSignIn } from "./useAfterSignIn";
import { Button } from "@/ui/Button";
import { useErrorMessage } from "@/ui/States";

export function SaveButton({ type, id }: { type: "venue" | "vendor"; id: string }) {
  const t = useT();
  const { account } = useAuth();
  const client = useQueryClient();
  const errorMessage = useErrorMessage();
  const key = ["saved", account?.id];
  const q = useQuery({ queryKey: key, queryFn: customerApi.saved, enabled: Boolean(account) });
  const saved = (type === "venue" ? q.data?.venues : q.data?.vendors)?.includes(id) ?? false;
  const mutation = useMutation({ mutationFn: () => customerApi.save({ type, id, saved: !saved }), onSuccess: (data) => client.setQueryData(key, data), onError: (e) => Alert.alert(t("s_could_not_save"), errorMessage(e)) });
  const toggle = useAfterSignIn(() => mutation.mutate());
  return <Button title={saved ? "Saved" : "Save"} icon={saved ? "heart" : "heart-outline"} variant="secondary" compact loading={mutation.isPending} onPress={toggle} />;
}
