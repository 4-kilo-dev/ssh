"use client";

import React from "react";
import { Send } from "lucide-react";

interface AdminSimulatorTabProps {
  ticketCategory: string;
  setTicketCategory: (v: string) => void;
  ticketSubject: string;
  setTicketSubject: (v: string) => void;
  ticketMessage: string;
  setTicketMessage: (v: string) => void;
  submittingTicket: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

export function AdminSimulatorTab({
  ticketCategory,
  setTicketCategory,
  ticketSubject,
  setTicketSubject,
  ticketMessage,
  setTicketMessage,
  submittingTicket,
  onSubmit,
}: AdminSimulatorTabProps) {
  return (
    <div className="card" style={{ padding: "20px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
      <div style={{ marginBottom: "16px", borderBottom: "1px solid var(--line)", paddingBottom: "12px" }}>
        <div style={{ fontSize: "11px", fontWeight: 600, color: "var(--teal)", marginBottom: "3px" }}>
          Support operations
        </div>
        <h2 style={{ fontSize: "16px", fontWeight: 600, margin: "0 0 4px", display: "flex", alignItems: "center", gap: "8px" }}>
          <Send size={18} style={{ color: "var(--teal)" }} />
          Create test inquiry
        </h2>
        <p style={{ margin: 0, color: "var(--muted)", fontSize: "13px" }}>
          Submit a test inquiry to verify the support queue and notification flow.
        </p>
      </div>

      <form onSubmit={onSubmit} className="form-grid-2col">
        <div>
          <label htmlFor="sim-cat" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
            Category *
          </label>
          <select
            id="sim-cat"
            value={ticketCategory}
            onChange={(e) => setTicketCategory(e.target.value)}
            className="field"
          >
            <option value="booking_dispute">Booking dispute</option>
            <option value="venue_verification">Venue verification</option>
            <option value="billing">Billing &amp; invoicing</option>
            <option value="technical">Technical support</option>
            <option value="general">General inquiry</option>
          </select>
        </div>

        <div>
          <label htmlFor="sim-subject" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
            Subject *
          </label>
          <input
            id="sim-subject"
            type="text"
            placeholder="Brief headline of the issue..."
            value={ticketSubject}
            onChange={(e) => setTicketSubject(e.target.value)}
            className="field"
            required
          />
        </div>

        <div className="form-grid-full">
          <label htmlFor="sim-msg" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
            Details *
          </label>
          <textarea
            id="sim-msg"
            rows={4}
            placeholder="Describe inquiry specifics, dates, customer/venue context..."
            value={ticketMessage}
            onChange={(e) => setTicketMessage(e.target.value)}
            className="field"
            required
            style={{ resize: "vertical" }}
          />
        </div>

        <div className="form-grid-full">
          <button
            type="submit"
            disabled={submittingTicket}
            className="btn btn-primary"
            style={{ fontSize: "12px", padding: "8px 16px", display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            <Send size={14} />
            <span>{submittingTicket ? "Submitting..." : "Submit test inquiry"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
