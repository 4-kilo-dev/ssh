import { useMutation } from "@tanstack/react-query";
import { File, Paths } from "expo-file-system";
import { Alert } from "react-native";
import { Button } from "@/ui/Button";
import { receiptBytes } from "@/api/client";
export function Attachment({ url }: { url?: string | null }) {
  const open = useMutation({
    mutationFn: async () => {
      if (!url) return;
      const { bytes, extension } = await receiptBytes(url);
      const file = new File(Paths.cache, "addis-receipt-" + Date.now() + "." + extension);
      file.create();
      try {
        file.write(bytes);
        if (!(await file.canPreview())) throw Error("This device has no viewer for this file.");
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
    onError: (e) => Alert.alert("Unable to open attachment", e.message),
  });
  if (!url) return null;
  return (
    <Button
      compact
      variant="secondary"
      title="View attachment"
      loading={open.isPending}
      onPress={() => open.mutate()}
    />
  );
}
