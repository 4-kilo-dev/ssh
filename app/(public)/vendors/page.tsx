"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Sparkles,
  ShieldCheck,
  Search,
  AlertCircle,
  Phone,
  Mail,
  MapPin,
  Tag,
  ArrowUpDown,
  RotateCcw,
  ArrowRight,
  Heart,
  Users,
} from "lucide-react";
import { useDemo } from "@/lib/store";
import { vendorImage } from "@/lib/images";

interface VendorItem {
  id: string;
  ownerId: string;
  name: string;
  category: string;
  description: string | null;
  priceRange: string | null;
  startingPriceEtb: number | null;
  phone: string | null;
  email: string | null;
  area: string | null;
  services?: string[];
  media?: string[];
  verified: boolean;
  boostStatus: "standard" | "boosted";
  boostScore: number;
  createdAt: string;
}

export default function VendorsDirectoryPage() {
  const { savedVendors, toggleSaved } = useDemo();
  const [vendors, setVendors] = useState<VendorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedArea, setSelectedArea] = useState<string>("all");
  const [verifiedOnly, setVerifiedOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");

  const categories = [
    "all",
    "Photography",
    "Catering",
    "Decor & Stage",
    "Sound & DJ",
    "Traditional Attire",
    "Cake & Pastry",
    "Beauty",
  ];

  const areas = [
    "all",
    "Bole",
    "Kazanchis",
    "Old Airport",
    "Piazza",
    "Tor Hailoch",
    "Megenagna",
  ];

  const loadVendors = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (selectedCategory !== "all") params.set("category", selectedCategory);
      if (selectedArea !== "all") params.set("area", selectedArea);
      if (verifiedOnly) params.set("verified", "true");
      params.set("limit", "100");

      const res = await fetch(`/api/vendors?${params.toString()}`);
      if (!res.ok) {
        throw new Error("Unable to load vendors right now.");
      }
      const data = await res.json();
      setVendors(Array.isArray(data.vendors) ? data.vendors : []);
    } catch {
      setErrorMsg("Unable to load the vendor directory right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, selectedArea, verifiedOnly]);

  useEffect(() => {
    loadVendors();
  }, [loadVendors]);

  const filteredVendors = vendors.filter((v) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      v.name.toLowerCase().includes(q) ||
      (v.description && v.description.toLowerCase().includes(q)) ||
      v.category.toLowerCase().includes(q) ||
      (v.area && v.area.toLowerCase().includes(q))
    );
  });

  return (
    <div className="page-stack">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem", marginBottom: "1rem" }}>
        <div>
          <h1 style={{ fontSize: "1.75rem", fontWeight: 700, margin: "0.5rem 0 0.25rem 0" }}>
            Addis Event Vendors Directory
          </h1>
          <p style={{ color: "var(--muted, #64748b)", margin: 0, fontSize: "0.925rem" }}>
            Photographers, caterers, stage decorators, and sound teams across Addis Ababa.
          </p>
        </div>
        <Link className="btn btn-secondary" href="/vendor/apply">
          List your business <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>

      {errorMsg && (
        <div
          className="conflict-alert"
          role="alert"
          style={{ marginBottom: "1.5rem", display: "flex", alignItems: "center", gap: "0.6rem" }}
        >
          <AlertCircle size={18} />
          <span>{errorMsg}</span>
        </div>
      )}

      <div
        className="card"
        style={{
          padding: "1rem",
          border: "1px solid var(--line)",
          marginBottom: "1.5rem",
          display: "flex",
          flexDirection: "column",
          gap: "0.85rem",
        }}
      >
        <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ flex: 1, minWidth: 260, position: "relative" }}>
            <Search size={16} style={{ position: "absolute", left: 12, top: 12, color: "var(--muted, #64748b)" }} />
            <input
              type="text"
              placeholder="Search vendor name, specialty, or keywords..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="field"
              style={{ width: "100%", paddingLeft: "2.25rem", fontSize: "0.875rem" }}
            />
          </div>

          <div style={{ minWidth: 160 }}>
            <select
              value={selectedArea}
              onChange={(e) => setSelectedArea(e.target.value)}
              className="field"
              style={{ width: "100%", fontSize: "0.875rem", padding: "0.55rem" }}
            >
              {areas.map((a) => (
                <option key={a} value={a}>
                  {a === "all" ? "All Addis Areas" : a}
                </option>
              ))}
            </select>
          </div>

          <label style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.85rem", cursor: "pointer", userSelect: "none" }}>
            <input
              type="checkbox"
              checked={verifiedOnly}
              onChange={(e) => setVerifiedOnly(e.target.checked)}
            />
            <span>Verified Partners Only</span>
          </label>

          <button
            type="button"
            onClick={() => loadVendors()}
            className="btn btn-outline"
            style={{ fontSize: "0.8rem", padding: "0.45rem 0.75rem", display: "flex", alignItems: "center", gap: "0.35rem" }}
          >
            <RotateCcw size={14} /> Refresh
          </button>
        </div>

        <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--muted, #64748b)", marginRight: "0.35rem" }}>
            Categories:
          </span>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`btn ${selectedCategory === cat ? "btn-primary" : "btn-outline"}`}
              style={{ fontSize: "0.75rem", padding: "0.25rem 0.65rem", textTransform: "capitalize" }}
            >
              {cat === "all" ? "All Categories" : cat}
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginBottom: "2rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.85rem" }}>
          <div style={{ fontSize: "0.95rem", fontWeight: 600 }}>
            Showing {filteredVendors.length} Vendors
          </div>
          <div style={{ fontSize: "0.8rem", color: "var(--muted, #64748b)", display: "flex", alignItems: "center", gap: "0.35rem" }}>
            <ArrowUpDown size={14} /> Ordered by: Featured → Verified → Recent
          </div>
        </div>

        {loading ? (
          <div className="card" style={{ padding: "3rem", textAlign: "center", color: "var(--muted, #64748b)" }}>
            Loading vendor directory...
          </div>
        ) : filteredVendors.length === 0 ? (
          <div className="card" style={{ padding: "3rem", textAlign: "center", color: "var(--muted, #64748b)" }}>
            No vendors found matching your current filters.
          </div>
        ) : (
          <div className="venue-grid vendor-market-grid">
            {filteredVendors.map((vendor) => {
              const isBoosted = vendor.boostStatus === "boosted";
              const isSaved = savedVendors.includes(vendor.id);
              const imageSrc = vendor.media?.[0] || vendorImage(vendor.category);
              const displayPrice =
                vendor.priceRange ||
                (vendor.startingPriceEtb ? `ETB ${vendor.startingPriceEtb.toLocaleString()}+` : null);

              return (
                <article
                  key={vendor.id}
                  className="venue-card vendor-market-card card"
                  style={{
                    border: isBoosted ? "2px solid var(--teal)" : "1px solid var(--line)",
                    background: isBoosted ? "rgba(13, 148, 136, 0.02)" : "#ffffff",
                    boxShadow: isBoosted ? "0 4px 14px rgba(13, 148, 136, 0.12)" : "none",
                  }}
                >
                  <div className="venue-image-wrap-rel">
                    <Link href={`/vendors/${vendor.id}`} className="venue-image-link" aria-label={`View details: ${vendor.name}`}>
                      <img
                        className="venue-image"
                        src={imageSrc}
                        alt={`${vendor.name} — ${vendor.category}`}
                        loading="lazy"
                        onError={(event) => { event.currentTarget.src = "/images/vendor-generic-1.svg"; }}
                      />
                      {vendor.area && <span className="photo-chip"><MapPin size={13} aria-hidden="true" />{vendor.area}</span>}
                      {isBoosted && <span className="card-toprated"><Sparkles size={12} aria-hidden="true" />Featured</span>}
                    </Link>
                    <button
                      type="button"
                      className="card-save-btn"
                      aria-pressed={isSaved}
                      aria-label={isSaved ? `Remove ${vendor.name} from saved` : `Save ${vendor.name}`}
                      onClick={() => toggleSaved(vendor.id)}
                    >
                      <Heart size={17} fill={isSaved ? "currentColor" : "none"} aria-hidden="true" />
                    </button>
                  </div>

                  <div className="venue-card-body">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", marginBottom: "0.45rem" }}>
                      <p className="eyebrow" style={{ margin: 0 }}>{vendor.category}</p>
                      {vendor.verified && (
                        <span
                          className="pill"
                          style={{
                            background: "rgba(16, 185, 129, 0.15)",
                            color: "#059669",
                            fontSize: "0.7rem",
                            fontWeight: 700,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.25rem",
                          }}
                        >
                          <ShieldCheck size={12} /> VERIFIED
                        </span>
                      )}
                    </div>

                    <h2 style={{ margin: "0 0 0.4rem" }}>
                      <Link href={`/vendors/${vendor.id}`}>{vendor.name}</Link>
                    </h2>

                    <p className="muted line-clamp-2" style={{ marginBottom: "0.75rem" }}>
                      {vendor.description || "Event service provider in Addis Ababa."}
                    </p>

                    <div className="venue-facts">
                      <span><Users size={15} aria-hidden="true" />{vendor.area || "Addis Ababa"}</span>
                      {displayPrice && <span>Starting at <strong>{displayPrice}</strong></span>}
                    </div>

                    <div className="tag-list">
                      {(vendor.services && vendor.services.length > 0 ? vendor.services.slice(0, 3) : [vendor.category]).map((srv) => (
                        <span
                          key={srv}
                          className="tag"
                          style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem" }}
                        >
                          <Tag size={12} /> {srv}
                        </span>
                      ))}
                    </div>

                    {(vendor.phone || vendor.email) && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.65rem", fontSize: "0.8rem", color: "var(--muted, #64748b)", marginTop: "0.5rem" }}>
                        {vendor.phone && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem" }}>
                            <Phone size={13} /> {vendor.phone}
                          </span>
                        )}
                        {vendor.email && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem" }}>
                            <Mail size={13} /> {vendor.email}
                          </span>
                        )}
                      </div>
                    )}

                    <Link
                      href={`/vendors/${vendor.id}`}
                      className="btn btn-primary full-width venue-card-cta"
                    >
                      View details <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
