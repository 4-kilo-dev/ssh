import { useT } from "@/i18n";
import { useMutation } from "@tanstack/react-query";
import { File, Paths } from "expo-file-system";
import { Alert } from "react-native";
import { Button } from "@/ui/Button";
import { receiptBytes } from "@/api/client";
export function Attachment({ url }: { url?: string | null }) {
  const t = useT();
  const open = useMutation({
    mutationFn: async () => {
      if (!url) return;
      const { bytes, extension } = await receiptBytes(url);
      const file = new File(Paths.cache, "addis-receipt-" + Date.now() + "." + extension);
      file.create();
      try {
        file.write(bytes);
        if (!(await file.canPreview())) throw Error(t("s_this_device_has_no_viewer_for_this_f"));
        await file.preview();
      } finally {
        // Android hands the URI to a separate viewer. Leave time for it to read the file.
        setTimeout(() => {
          try {
            if (file.exists) file.delete();
          } catch {}
        }, 60000);
      }
    },
    onError: (e) => Alert.alert(t("s_unable_to_open_attachment"), e.message),
  });
  if (!url) return null;
  return (
    <Button
      compact
      variant="secondary"
      title={t("s_view_attachment")}
      loading={open.isPending}
      onPress={() => open.mutate()}
    />
  );
}
