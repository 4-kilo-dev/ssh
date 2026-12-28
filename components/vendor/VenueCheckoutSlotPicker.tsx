"use client";

import React, { useEffect, useMemo } from "react";
import { todayInAddis } from "@/components/manager/manager-dates";
import { filterPackagesForHall } from "@/lib/booking-package-rules";
import { formatETB } from "@/lib/format";

interface VenueCheckoutSlotPickerProps {
  locale: "en" | "am";
  halls: any[];
  packages: any[];
  slotHallId: string;
  setSlotHallId: (val: string) => void;
  slotPackageId: string;
  setSlotPackageId: (val: string) => void;
  slotDate: string;
  setSlotDate: (val: string) => void;
  slotGuests: string;
  setSlotGuests: (val: string) => void;
  slotStartHour: string;
  setSlotStartHour: (val: string) => void;
  slotEndHour: string;
  setSlotEndHour: (val: string) => void;
  holdingCheckout: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function VenueCheckoutSlotPicker({
  locale,
  halls,
  packages,
  slotHallId,
  setSlotHallId,
  slotPackageId,
  setSlotPackageId,
  slotDate,
  setSlotDate,
  slotGuests,
  setSlotGuests,
  slotStartHour,
  setSlotStartHour,
  slotEndHour,
  setSlotEndHour,
  holdingCheckout,
  onConfirm,
  onCancel,
}: VenueCheckoutSlotPickerProps) {
  const selectedHall = halls.find((h) => h.id === slotHallId) ?? null;
  const compatiblePackages = useMemo(
    () => filterPackagesForHall(packages, selectedHall),
    [packages, selectedHall]
  );

  useEffect(() => {
    if (slotPackageId && !compatiblePackages.some((p) => p.id === slotPackageId)) {
      setSlotPackageId("");
    }
  }, [compatiblePackages, slotPackageId, setSlotPackageId]);

  return (
    <div className="msg-slot-picker">
      <strong style={{ fontSize: "13px", color: "var(--ink)" }}>
        Select Hall &amp; Time Slot to Lock 30-Minute Checkout Hold
      </strong>
      <div className="msg-slot-picker-grid">
        <div>
          <label className="label">Hall *</label>
          <select
            className="field"
            value={slotHallId}
            onChange={(e) => setSlotHallId(e.target.value)}
          >
            {halls.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} (Cap {h.capacity} · {formatETB(h.pricePerDayEtb, locale)})
              </option>
            ))}
          </select>
        </div>
        {compatiblePackages.length > 0 && (
          <div>
            <label className="label">Package (optional)</label>
            <select
              className="field"
              value={slotPackageId}
              onChange={(e) => setSlotPackageId(e.target.value)}
            >
              <option value="">Hall Only</option>
              {compatiblePackages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({formatETB(p.priceEtb, locale)})
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="label">Event Date *</label>
          <input
            type="date"
            className="field"
            min={todayInAddis()}
            value={slotDate}
            onChange={(e) => setSlotDate(e.target.value)}
          />
        </div>
        <div>
          <label className="label">Guests</label>
          <input
            type="number"
            min={1}
            className="field"
            value={slotGuests}
            onChange={(e) => setSlotGuests(e.target.value)}
          />
        </div>
        <div>
          <label className="label">Start Hour (EAT)</label>
          <input
            type="number"
            min={6}
            max={22}
            className="field"
            value={slotStartHour}
            onChange={(e) => setSlotStartHour(e.target.value)}
          />
        </div>
        <div>
          <label className="label">End Hour (EAT)</label>
          <input
            type="number"
            min={7}
            max={23}
            className="field"
            value={slotEndHour}
            onChange={(e) => setSlotEndHour(e.target.value)}
          />
        </div>
      </div>
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn btn-primary"
          disabled={holdingCheckout || !slotHallId}
          onClick={onConfirm}
        >
          {holdingCheckout ? "Locking 30m Hold..." : "Lock 30-Min Hold & Proceed to Payment"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
