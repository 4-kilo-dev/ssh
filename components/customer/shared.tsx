"use client";

import React, { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { t } from "@/lib/i18n";
import { useDemo } from "@/lib/store";

export function useLoading() {
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setLoading(false), 220);
    return () => window.clearTimeout(timer);
  }, []);
  return loading;
}

export function DemoPaymentNotice() {
  const { locale } = useDemo();
  return (
    <div className="demo-notice" role="note">
      <ShieldAlert size={18} aria-hidden="true" />
      <div>
        <strong>{t("demoNotice", locale)}</strong>
        <p>
          {t("noTransactions", locale)} {t("noCredentials", locale)}
        </p>
      </div>
    </div>
  );
}

export function customerAccount(demo: ReturnType<typeof useDemo>) {
  return (
    demo.customers.find((item) => item.id === "customer-1") ||
    demo.customers[0] || { id: "customer-1", name: "Hana Bekele", phone: "0911000000" }
  );
}

export function PageHeading({ title, description }: { title: string; description?: string }) {
  const { locale } = useDemo();
  return (
    <header className="page-heading">
      <p className="eyebrow">{t("homeKicker", locale)}</p>
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </header>
  );
}
