"use client";

import React, { Suspense } from "react";
import { CustomerVendorBrowser } from "@/components/VendorFlow";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";

export default function VendorsDirectoryPage() {
  return (
    <Suspense fallback={<LoadingSkeleton label="Loading vendor directory…" rows={6} />}>
      <CustomerVendorBrowser />
    </Suspense>
  );
}
