export interface PaymentProviderOption {
  value: string;
  label: string;
}

export const PAYMENT_PROVIDERS: ReadonlyArray<PaymentProviderOption> = [
  { value: "telebirr", label: "Telebirr" },
  { value: "cbe", label: "CBE Bank" },
  { value: "awash", label: "Awash Bank" },
  { value: "abyssinia", label: "Bank of Abyssinia" },
  { value: "dashen", label: "Dashen Bank" },
  { value: "other_bank", label: "Other Bank" },
];

export const PLATFORM_PAYMENT_PROVIDERS: ReadonlyArray<PaymentProviderOption> =
  PAYMENT_PROVIDERS.filter((provider) => provider.value !== "other_bank");

export async function uploadReceiptFile(file: File): Promise<string> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch("/api/uploads/receipt", { method: "POST", body: fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.url) {
    throw new Error(data?.error || "Upload failed");
  }
  return String(data.url);
}

export async function verifyPaymentTransfer(input: {
  paymentId: string;
  action: "approve" | "reject";
  rejectionReason?: string;
  overrideReason?: string;
}): Promise<any> {
  const res = await fetch(`/api/payments/${encodeURIComponent(input.paymentId)}/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: input.action,
      rejectionReason: input.rejectionReason,
      overrideReason: input.overrideReason,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || "Failed to verify payment");
  }
  return data;
}
