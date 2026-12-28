"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { FALLBACK_LANDING_HERO_IMAGE, LANDING_HERO_IMAGE } from "@/lib/images";

interface AuthSplitShellProps {
  children: React.ReactNode;
}

export function AuthSplitShell({ children }: AuthSplitShellProps) {
  const [imgSrc, setImgSrc] = useState(LANDING_HERO_IMAGE);

  return (
    <div className="auth-split-wrapper">
      <div className="auth-split-card">
        <aside className="auth-split-visual" aria-label="Addis Gathering overview">
          <img
            src={imgSrc}
            alt="Addis Ababa event venue"
            className="auth-split-img"
            onError={() => setImgSrc(FALLBACK_LANDING_HERO_IMAGE)}
          />
          <div className="auth-split-scrim" aria-hidden="true" />
          <div className="auth-split-copy">
            <Link href="/" className="auth-split-brand">
              <span className="auth-split-mark" aria-hidden="true">
                <span />
                <span />
              </span>
              <strong>Addis Gathering</strong>
            </Link>

            <div className="auth-split-main">
              <h2>Discover and book Addis Ababa&apos;s best event spaces</h2>
              <ul className="auth-split-points">
                <li>
                  <Check size={15} aria-hidden="true" />
                  <span>Verified venues &amp; real date availability</span>
                </li>
                <li>
                  <Check size={15} aria-hidden="true" />
                  <span>Transparent ETB pricing &amp; held dates</span>
                </li>
                <li>
                  <Check size={15} aria-hidden="true" />
                  <span>Trusted local event vendors in one place</span>
                </li>
              </ul>
            </div>

            <Link href="/venues/apply" className="auth-split-partner-link">
              <span>Have a venue or service? List with us</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </aside>

        <section className="auth-split-form-pane">
          <div className="auth-split-form-inner">{children}</div>
        </section>
      </div>
    </div>
  );
}

export function AuthRedirectSpinner({ label = "Signing you in…" }: { label?: string }) {
  return (
    <div className="auth-spinner-wrap" role="status" aria-live="polite">
      <div className="auth-spinner-card">
        <Loader2 className="auth-spinner-icon" size={28} aria-hidden="true" />
        <p className="auth-spinner-label">{label}</p>
      </div>
    </div>
  );
}
