"use client";

import { useParams } from "next/navigation";
import { VendorProfile } from "@/components/VendorFlow";
import { SignedInGate } from "@/components/AuthGate";

export default function VendorDetailPage() {
  const params = useParams();
  const id = Array.isArray(params.id) ? params.id[0] : (params.id as string);
  return (
    <SignedInGate>
      <VendorProfile vendorId={id} />
    </SignedInGate>
  );
}
