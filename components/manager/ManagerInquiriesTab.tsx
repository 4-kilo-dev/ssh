"use client";

import React from "react";
import { MessageSquare, Send } from "lucide-react";
import type { InquiryItem, InquiryMessageItem } from "./types";

interface ManagerInquiriesTabProps {
  inquiries: InquiryItem[];
  selectedInquiry: InquiryItem | null;
  inquiryMessages: InquiryMessageItem[];
  replyContent: string;
  setReplyContent: (val: string) => void;
  sendingReply: boolean;
  onRefreshInquiries: () => void;
  onSelectInquiry: (inq: InquiryItem) => void;
  onSendReply: (e: React.FormEvent) => void;
  simCustomer: "A" | "B";
  setSimCustomer: (val: "A" | "B") => void;
  simSubject: string;
  setSimSubject: (val: string) => void;
  simMessage: string;
  setSimMessage: (val: string) => void;
  simSubmitting: boolean;
  onSendSimulatedInquiry: (e: React.FormEvent) => void;
}

export function ManagerInquiriesTab({
  inquiries,
  selectedInquiry,
  inquiryMessages,
  replyContent,
  setReplyContent,
  sendingReply,
  onRefreshInquiries,
  onSelectInquiry,
  onSendReply,
  simCustomer,
  setSimCustomer,
  simSubject,
  setSimSubject,
  simMessage,
  setSimMessage,
  simSubmitting,
  onSendSimulatedInquiry,
}: ManagerInquiriesTabProps) {
  return (
    <div className="card" style={{ padding: "24px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "10px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <MessageSquare size={20} style={{ color: "var(--teal)" }} />
          <div>
            <h3 style={{ margin: 0, fontSize: "17px" }}>Customer Inquiries &amp; Messages ({inquiries.length})</h3>
            <p style={{ margin: "2px 0 0", fontSize: "13px", color: "var(--muted)" }}>
              Pre-booking inquiry threads between customers and this venue. Private messages are strictly authorized.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefreshInquiries}
          className="btn btn-secondary"
          style={{ fontSize: "12px", padding: "6px 12px" }}
        >
          Refresh Inquiries
        </button>
      </div>

      {inquiries.length === 0 ? (
        <div
          style={{
            padding: "30px",
            textAlign: "center",
            background: "var(--paper)",
            borderRadius: "8px",
            border: "1px dashed var(--line)",
            color: "var(--muted)",
            fontSize: "13px",
          }}
        >
          <MessageSquare size={28} style={{ margin: "0 auto 8px", opacity: 0.5 }} />
          <p style={{ margin: 0 }}>No customer inquiries yet for this venue.</p>
          <p style={{ margin: "4px 0 0", fontSize: "12px" }}>
            Use the inquiry simulator form below to submit a question as a customer.
          </p>
        </div>
      ) : (
        <div className="manager-split-layout">
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <h5 style={{ margin: "0 0 6px", fontSize: "12px", fontWeight: 700, color: "var(--muted)" }}>
              Inquiry Threads ({inquiries.length})
            </h5>
            {inquiries.map((inq) => {
              const isSelected = selectedInquiry?.id === inq.id;
              return (
                <button
                  key={inq.id}
                  type="button"
                  onClick={() => onSelectInquiry(inq)}
                  style={{
                    textAlign: "left",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: `1px solid ${isSelected ? "var(--teal)" : "var(--line)"}`,
                    background: isSelected ? "var(--teal-soft)" : "var(--paper)",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                  }}
                >
                  <strong style={{ fontSize: "13px", color: isSelected ? "var(--teal-dark)" : "var(--ink)" }}>
                    {inq.subject || "Venue Inquiry"}
                  </strong>
                  <span style={{ fontSize: "11px", color: "var(--muted)" }}>
                    From: {inq.customerId.slice(0, 8)} •{" "}
                    {new Date(inq.updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              background: "var(--paper)",
              borderRadius: "8px",
              border: "1px solid var(--line)",
              padding: "16px",
              minHeight: "340px",
            }}
          >
            {selectedInquiry ? (
              <>
                <div style={{ borderBottom: "1px solid var(--line)", paddingBottom: "10px", marginBottom: "12px" }}>
                  <h4 style={{ margin: 0, fontSize: "14px" }}>{selectedInquiry.subject || "Inquiry Details"}</h4>
                  <span style={{ fontSize: "11px", color: "var(--muted)" }}>
                    Thread #{selectedInquiry.id.slice(0, 8)} • Customer: {selectedInquiry.customerId.slice(0, 8)}
                  </span>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                    maxHeight: "320px",
                    flex: 1,
                    overflowY: "auto",
                    paddingRight: "6px",
                    marginBottom: "14px",
                  }}
                >
                  {inquiryMessages.map((msg) => {
                    const isManagerSender = msg.senderId !== selectedInquiry.customerId;
                    return (
                      <div
                        key={msg.id}
                        style={{
                          alignSelf: isManagerSender ? "flex-end" : "flex-start",
                          maxWidth: "80%",
                          background: isManagerSender ? "var(--teal-soft)" : "var(--surface)",
                          border: `1px solid ${isManagerSender ? "var(--teal)" : "var(--line)"}`,
                          borderRadius: "8px",
                          padding: "8px 12px",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", marginBottom: "3px" }}>
                          <span
                            style={{
                              fontSize: "10px",
                              fontWeight: 700,
                              color: isManagerSender ? "var(--teal-dark)" : "var(--muted)",
                            }}
                          >
                            {isManagerSender ? "You (Manager)" : "Customer"}
                          </span>
                          <span style={{ fontSize: "10px", color: "var(--muted)" }}>
                            {new Date(msg.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </span>
                        </div>
                        <p style={{ margin: 0, fontSize: "13px", whiteSpace: "pre-wrap" }}>{msg.content}</p>
                      </div>
                    );
                  })}
                </div>

                <form onSubmit={onSendReply} style={{ display: "flex", gap: "8px", alignItems: "flex-end" }}>
                  <div style={{ flex: 1 }}>
                    <input
                      className="field"
                      value={replyContent}
                      onChange={(e) => setReplyContent(e.target.value)}
                      placeholder="Type a reply to the customer..."
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={sendingReply || !replyContent.trim()}
                    style={{ padding: "8px 14px", fontSize: "12px" }}
                  >
                    <Send size={13} aria-hidden="true" />
                    {sendingReply ? "Sending..." : "Reply"}
                  </button>
                </form>
              </>
            ) : (
              <div style={{ textAlign: "center", color: "var(--muted)", padding: "40px 0" }}>
                Select a conversation on the left to read messages.
              </div>
            )}
          </div>
        </div>
      )}

      <form
        onSubmit={onSendSimulatedInquiry}
        style={{
          marginTop: "20px",
          padding: "16px",
          background: "var(--paper)",
          borderRadius: "8px",
          border: "1px solid var(--line)",
        }}
      >
        <h5 style={{ margin: "0 0 10px", fontSize: "13px", fontWeight: 700 }}>
          Simulate Customer Sending an Inquiry to this Venue
        </h5>
        <div className="form-grid-2col">
          <div>
            <label className="label" htmlFor="sim-cust" style={{ fontSize: "11px" }}>From Customer</label>
            <select
              id="sim-cust"
              className="field"
              value={simCustomer}
              onChange={(e) => setSimCustomer(e.target.value as "A" | "B")}
            >
              <option value="A">Customer Dawit (+251915112233)</option>
              <option value="B">Customer Sara (+251915999902)</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="sim-subj" style={{ fontSize: "11px" }}>Subject</label>
            <input
              id="sim-subj"
              className="field"
              value={simSubject}
              onChange={(e) => setSimSubject(e.target.value)}
              placeholder="e.g. Wedding decor policy"
              required
            />
          </div>
          <div className="form-grid-full">
            <label className="label" htmlFor="sim-msg" style={{ fontSize: "11px" }}>Message</label>
            <input
              id="sim-msg"
              className="field"
              value={simMessage}
              onChange={(e) => setSimMessage(e.target.value)}
              placeholder="e.g. Can we bring our own lighting and florist?"
              required
            />
          </div>
        </div>

        <div style={{ marginTop: "12px", display: "flex", justifyContent: "flex-end" }}>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={simSubmitting || !simMessage.trim()}
            style={{ padding: "6px 14px", fontSize: "12px" }}
          >
            <Send size={13} aria-hidden="true" />
            {simSubmitting ? "Sending Inquiry..." : "Send Inquiry as Customer"}
          </button>
        </div>
      </form>
    </div>
  );
}
