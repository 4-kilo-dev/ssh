"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, ChevronDown, Sparkles } from "lucide-react";

export function PartnerApplyMenu() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="partner-apply-menu">
      <button
        type="button"
        className="partner-apply-trigger"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
      >
        <span>Become a partner</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>

      {open && (
        <div className="partner-apply-popover" role="menu" aria-label="Partner application options">
          <Link
            href="/venues/apply"
            role="menuitem"
            className="partner-apply-option"
            onClick={() => setOpen(false)}
          >
            <span className="partner-apply-icon" aria-hidden="true">
              <Building2 size={18} />
            </span>
            <span className="partner-apply-copy">
              <strong>Apply as a Venue Manager</strong>
              <small>List your hall, ballroom, garden, or event space</small>
            </span>
          </Link>

          <Link
            href="/vendor/apply"
            role="menuitem"
            className="partner-apply-option"
            onClick={() => setOpen(false)}
          >
            <span className="partner-apply-icon" aria-hidden="true">
              <Sparkles size={18} />
            </span>
            <span className="partner-apply-copy">
              <strong>Apply as a Vendor</strong>
              <small>Offer photography, catering, decor, or DJ services</small>
            </span>
          </Link>
        </div>
      )}
    </div>
  );
}
