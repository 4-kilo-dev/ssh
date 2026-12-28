"use client";

import React from "react";
import { FileText, Gem, Mail, Phone } from "lucide-react";
import { t, type Locale } from "@/lib/i18n";

interface ListingThingsToKnowProps {
  depositLabel: string;
  policies?: string;
  contactPhone?: string;
  contactEmail?: string;
  locale: Locale;
}

export function ListingThingsToKnow({
  depositLabel,
  policies,
  contactPhone,
  contactEmail,
  locale,
}: ListingThingsToKnowProps) {
  return (
    <section className="vd-section">
      <h2>Things to know</h2>
      <div className="vd-things-grid">
        <div className="vd-thing-col">
          <h3>
            <Gem size={16} aria-hidden="true" />
            Deposit &amp; booking
          </h3>
          <p>
            {depositLabel} required to lock your event date once confirmed by the venue.
          </p>
          <span>Direct bank / Telebirr transfer accepted.</span>
        </div>
        <div className="vd-thing-col">
          <h3>
            <FileText size={16} aria-hidden="true" />
            Venue policies
          </h3>
          <p>{policies || t("dateRule", locale)}</p>
        </div>
        <div className="vd-thing-col">
          <h3>
            <Phone size={16} aria-hidden="true" />
            Direct contact
          </h3>
          {contactPhone && <span>{contactPhone}</span>}
          {contactEmail && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
              <Mail size={13} aria-hidden="true" /> {contactEmail}
            </span>
          )}
          {!contactPhone && !contactEmail && (
            <p>Message the venue below for direct phone and email details.</p>
          )}
        </div>
      </div>
    </section>
  );
}
