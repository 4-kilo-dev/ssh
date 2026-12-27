"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Building2, CheckCircle2, Sparkles } from "lucide-react";
import { useSession } from "@/components/SessionProvider";

const VENUE_TYPES = [
  "Wedding hall",
  "Hotel ballroom",
  "Garden venue",
  "Conference space",
];

const POPULAR_AREAS = [
  "Bole / Edna Mall",
  "Kazanchis",
  "Sar Bet",
  "Atlas",
  "CMC",
  "Megenagna",
  "Old Airport",
  "4 Kilo",
];

export function VenueApplicationForm() {
  const { account } = useSession();

  const [venueName, setVenueName] = useState("");
  const [type, setType] = useState(VENUE_TYPES[0]);
  const [area, setArea] = useState("");
  const [capacity, setCapacity] = useState("");
  const [startingPriceEtb, setStartingPriceEtb] = useState("");
  const [description, setDescription] = useState("");
  const [managerName, setManagerName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<{
    venueName: string;
    phone: string;
  } | null>(null);

  useEffect(() => {
    if (!account) return;
    setManagerName((prev) => prev || account.name || "");
    setPhone((prev) => prev || account.phone || "");
  }, [account]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/venues/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venueName,
          type,
          area,
          capacity: capacity ? Number(capacity) : undefined,
          startingPriceEtb: startingPriceEtb ? Number(startingPriceEtb) : undefined,
          description,
          managerName,
          phone,
          email,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not submit your application. Please try again.");
      }

      setSubmitted({
        venueName: data.application?.venueName || venueName,
        phone: data.application?.phone || phone,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not submit your application. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="page-stack venue-apply-page">
        <div className="card venue-apply-card">
          <div className="success-mark" aria-hidden="true">
            <CheckCircle2 size={28} />
          </div>
          <h1 style={{ margin: "0 auto", textAlign: "center" }}>Application received</h1>
          <p className="muted" style={{ margin: "0 auto", maxWidth: "56ch", textAlign: "center" }}>
            Thank you for applying to list <strong>{submitted.venueName}</strong> on Addis
            Gathering. Our team has been notified and will reach out to{" "}
            <strong>{submitted.phone}</strong> with your onboarding activation link once reviewed.
          </p>
          <div className="form-actions" style={{ justifyContent: "center" }}>
            <Link href="/" className="btn btn-primary">
              Back to venues
            </Link>
            <Link href="/vendor/apply" className="btn btn-secondary">
              Apply as a vendor instead
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-stack venue-apply-page">
      <header className="page-heading">
        <p className="eyebrow">
          <Building2 size={14} aria-hidden="true" />
          <span>Venue Partner Application</span>
        </p>
        <h1>List your venue on Addis Gathering</h1>
        <p>
          Tell us about your event space and contact details. Once approved, our team will send
          your venue manager activation link so you can manage halls, pricing, and bookings.
        </p>
        <Link href="/vendor/apply" className="venue-apply-switch">
          <Sparkles size={14} aria-hidden="true" />
          <span>Offering photography, catering, decor, or other services? Apply as a vendor</span>
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </header>

      <form className="card venue-apply-card" onSubmit={handleSubmit}>
        {error && (
          <div className="outcome-message error-message" role="alert" style={{ margin: 0 }}>
            <p>{error}</p>
          </div>
        )}

        <div className="venue-apply-grid">
          <label className="venue-apply-full">
            <span className="label" style={{ marginTop: 0 }}>Venue Name *</span>
            <input
              type="text"
              className="field"
              required
              placeholder="e.g. Skylight Grand Hall"
              value={venueName}
              onChange={(e) => setVenueName(e.target.value)}
            />
          </label>

          <label>
            <span className="label" style={{ marginTop: 0 }}>Venue Type *</span>
            <select
              className="field"
              value={type}
              onChange={(e) => setType(e.target.value)}
              required
            >
              {VENUE_TYPES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span className="label" style={{ marginTop: 0 }}>Area in Addis Ababa *</span>
            <input
              type="text"
              className="field"
              list="venue-apply-areas"
              required
              placeholder="e.g. Bole / Edna Mall"
              value={area}
              onChange={(e) => setArea(e.target.value)}
            />
            <datalist id="venue-apply-areas">
              {POPULAR_AREAS.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </label>

          <label>
            <span className="label" style={{ marginTop: 0 }}>Max Guest Capacity (optional)</span>
            <input
              type="number"
              className="field"
              min={1}
              placeholder="e.g. 500"
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
            />
          </label>

          <label>
            <span className="label" style={{ marginTop: 0 }}>Starting Price in ETB (optional)</span>
            <input
              type="number"
              className="field"
              min={1}
              placeholder="e.g. 150000"
              value={startingPriceEtb}
              onChange={(e) => setStartingPriceEtb(e.target.value)}
            />
          </label>

          <label className="venue-apply-full">
            <span className="label" style={{ marginTop: 0 }}>Venue Description &amp; Facilities (optional)</span>
            <textarea
              className="field textarea"
              placeholder="Briefly describe your halls, outdoor/indoor options, parking, catering, or stage setup."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>

          <label>
            <span className="label" style={{ marginTop: 0 }}>Manager Full Name *</span>
            <input
              type="text"
              className="field"
              required
              placeholder="Full name"
              value={managerName}
              onChange={(e) => setManagerName(e.target.value)}
            />
          </label>

          <label>
            <span className="label" style={{ marginTop: 0 }}>Ethiopian Mobile Phone *</span>
            <input
              type="tel"
              className="field"
              required
              placeholder="0911 223 344 or +251..."
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>

          <label className="venue-apply-full">
            <span className="label" style={{ marginTop: 0 }}>Email Address (optional)</span>
            <input
              type="email"
              className="field"
              placeholder="you@venue.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
        </div>

        <div className="form-actions">
          <Link href="/" className="btn btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "Submitting..." : "Submit Venue Application"}
          </button>
        </div>
      </form>
    </div>
  );
}
