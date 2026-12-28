"use client";

import React from "react";
import { useDemo } from "@/lib/store";

export function useDemoLoading() {
  const { catalogReady } = useDemo();
  return !catalogReady;
}

export function PageHeading({
  kicker,
  title,
  description,
}: {
  kicker?: string;
  title: string;
  description?: string;
}) {
  return (
    <header className="page-heading">
      {kicker && <div className="eyebrow">{kicker}</div>}
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </header>
  );
}
