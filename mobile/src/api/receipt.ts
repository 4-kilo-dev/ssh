import { File } from "expo-file-system";
import { api } from "@/api/client";
export async function pickFile(receipt: boolean) {
  const picked = await File.pickFileAsync();
  if (picked.canceled) return;
  const file = picked.result;
  if (file.size > 10 * 1024 * 1024) throw Error("Choose a file up to 10 MB.");
  const type =
    file.type ||
    (
      {
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        png: "image/png",
        webp: "image/webp",
        avif: "image/avif",
        pdf: "application/pdf",
      } as Record<string, string>
    )[file.name.split(".").pop()!.toLowerCase()];
  if (!receipt && type === "application/pdf") throw Error("Select an image.");
  if (!["image/jpeg", "image/png", "image/webp", "image/avif", "application/pdf"].includes(type))
    throw Error("Choose JPEG, PNG, WebP, AVIF or PDF.");
  const body = new FormData();
  body.append("file", { uri: file.uri, name: file.name, type } as unknown as Blob);
  return body;
}
export async function pickReceipt() {
  const body = await pickFile(true);
  if (!body) return;
  return (await api<{ url: string }>("/api/uploads/receipt", { method: "POST", body })).url;
}
