import { api } from "./client";
export function pickFile(receipt: boolean): Promise<FormData | undefined> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    const types = ["image/jpeg", "image/png", "image/webp", "image/avif"];
    if (receipt) types.push("application/pdf");
    input.type = "file";
    input.accept = types.join(",");
    input.oncancel = () => resolve(undefined);
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(undefined);
      if (file.size > 10485760 || !types.includes(file.type))
        return reject(Error("Select a supported file up to 10 MB."));
      const body = new FormData();
      body.append("file", file);
      resolve(body);
    };
    input.click();
  });
}
export async function pickReceipt() {
  const body = await pickFile(true);
  if (!body) return;
  return (await api<{ url: string }>("/api/uploads/receipt", { method: "POST", body })).url;
}
