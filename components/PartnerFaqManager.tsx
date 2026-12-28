"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Edit3,
  MessageCircleQuestion,
  PauseCircle,
  PlayCircle,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type { PartnerFaqItem } from "@/components/manager/types";

const MAX_FAQS = 8;
const MAX_QUESTION_LEN = 160;
const MAX_ANSWER_LEN = 1000;

interface PartnerFaqManagerProps {
  partnerType: "venue" | "vendor";
  partnerId: string;
  partnerName?: string;
  listingPriceRange?: string | null;
}

export function PartnerFaqManager({
  partnerType,
  partnerId,
  partnerName,
  listingPriceRange,
}: PartnerFaqManagerProps) {
  const basePath =
    partnerType === "venue"
      ? `/api/venues/${encodeURIComponent(partnerId)}/faqs`
      : `/api/vendors/${encodeURIComponent(partnerId)}/faqs`;

  const [faqs, setFaqs] = useState<PartnerFaqItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadFaqs = useCallback(async () => {
    if (!partnerId) return;
    setLoading(true);
    try {
      const res = await fetch(`${basePath}?manage=true`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to load FAQ auto-replies");
      }
      setFaqs(Array.isArray(data.faqs) ? data.faqs : []);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load FAQ auto-replies",
      });
    } finally {
      setLoading(false);
    }
  }, [basePath, partnerId]);

  useEffect(() => {
    loadFaqs();
  }, [loadFaqs]);

  const activeCount = faqs.filter((f) => f.isActive).length;
  const amounts = (text: string) => (text.match(/\d[\d,]*/g) ?? []).map((n) => n.replaceAll(",", ""));
  const listingAmounts = amounts(listingPriceRange || "");
  const priceFaqs = listingAmounts.length ? faqs.filter((f) => f.isActive && /ETB|birr/i.test(f.answer) && amounts(f.answer).some((n) => !listingAmounts.includes(n))) : [];

  const openCreateForm = () => {
    setEditingId(null);
    setQuestion("");
    setAnswer("");
    setFeedback(null);
    setFormOpen(true);
  };

  const openEditForm = (faq: PartnerFaqItem) => {
    setEditingId(faq.id);
    setQuestion(faq.question);
    setAnswer(faq.answer);
    setFeedback(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setQuestion("");
    setAnswer("");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedQ = question.trim();
    const trimmedA = answer.trim();
    if (!trimmedQ || !trimmedA) {
      setFeedback({
        type: "error",
        text: "Both a question and a pre-written answer are required.",
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const url = editingId
        ? `${basePath}/${encodeURIComponent(editingId)}`
        : basePath;
      const method = editingId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmedQ,
          answer: trimmedA,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to save FAQ auto-reply");
      }

      closeForm();
      setFeedback({
        type: "success",
        text: editingId
          ? "FAQ auto-reply updated."
          : "FAQ auto-reply added. Customers can now tap it in chat for an instant reply.",
      });
      await loadFaqs();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Unable to save FAQ auto-reply",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (faq: PartnerFaqItem) => {
    setBusyId(faq.id);
    setFeedback(null);
    try {
      const res = await fetch(`${basePath}/${encodeURIComponent(faq.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !faq.isActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to update FAQ status");
      }
      setFaqs((prev) =>
        prev.map((item) =>
          item.id === faq.id ? { ...item, isActive: !faq.isActive } : item
        )
      );
      setFeedback({
        type: "success",
        text: !faq.isActive
          ? "FAQ auto-reply activated."
          : "FAQ auto-reply paused (hidden from customer chat).",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Unable to update FAQ status",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= faqs.length) return;

    const currentItem = faqs[index];
    const swapItem = faqs[targetIndex];
    setBusyId(currentItem.id);
    setFeedback(null);

    try {
      const reordered = [...faqs];
      reordered[index] = swapItem;
      reordered[targetIndex] = currentItem;

      await Promise.all(
        reordered.map((item, idx) =>
          fetch(`${basePath}/${encodeURIComponent(item.id)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sortOrder: idx }),
          }).then(async (res) => {
            if (!res.ok) {
              const data = await res.json().catch(() => ({}));
              throw new Error(data.error || "Failed to reorder FAQs");
            }
          })
        )
      );

      setFaqs(reordered.map((item, idx) => ({ ...item, sortOrder: idx })));
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to reorder FAQs",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (faq: PartnerFaqItem) => {
    setBusyId(faq.id);
    setFeedback(null);
    try {
      const res = await fetch(`${basePath}/${encodeURIComponent(faq.id)}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to delete FAQ");
      }
      if (editingId === faq.id) {
        closeForm();
      }
      setFeedback({ type: "success", text: "FAQ auto-reply deleted." });
      await loadFaqs();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Unable to delete FAQ",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      className="card"
      style={{ padding: "24px", display: "grid", gap: "16px" }}
      aria-label="Chat FAQ Auto-Replies"
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", gap: "10px" }}>
          <MessageCircleQuestion
            size={20}
            style={{ color: "var(--teal)", marginTop: "2px", flexShrink: 0 }}
            aria-hidden="true"
          />
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <h3 style={{ margin: 0, fontSize: "17px", color: "var(--ink)" }}>
                Chat FAQ Auto-Replies
              </h3>
              <span
                className="pill"
                style={{
                  background: "var(--teal-soft)",
                  color: "var(--ink)",
                  fontSize: "11px",
                  fontWeight: 700,
                }}
              >
                {activeCount} active · {faqs.length}/{MAX_FAQS}
              </span>
            </div>
            <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>
              Optional{partnerName ? ` for ${partnerName}` : ""}: active questions pop up when
              customers open chat and reply automatically with your pre-written answer — without
              pinging managers unless the customer asks a custom question.
            </p>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={formOpen && !editingId ? closeForm : openCreateForm}
          disabled={!formOpen && faqs.length >= MAX_FAQS}
          style={{ fontSize: "12px", padding: "8px 12px" }}
        >
          {formOpen && !editingId ? (
            <>
              <X size={14} aria-hidden="true" /> Cancel
            </>
          ) : (
            <>
              <Plus size={14} aria-hidden="true" /> Add FAQ
            </>
          )}
        </button>
      </div>

      {priceFaqs.length > 0 && <div className="small-note" role="status">
        Review pricing for this listing ({listingPriceRange}). These active FAQs contain different numbers and may describe another package.
        <ul>{priceFaqs.map((faq) => <li key={faq.id}>{faq.question} — {faq.answer}</li>)}</ul>
        Include the package name, duration and equipment when describing a price.
      </div>}
      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={feedback.type === "error" ? "error-message" : "success-message"}
          style={{
            padding: "10px 12px",
            borderRadius: "8px",
            fontSize: "13px",
          }}
        >
          {feedback.text}
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={handleSave}
          style={{
            background: "var(--paper)",
            border: "1px solid var(--line)",
            borderRadius: "10px",
            padding: "16px",
            display: "grid",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong style={{ fontSize: "14px", color: "var(--ink)" }}>
              {editingId ? "Edit FAQ Auto-Reply" : "New FAQ Auto-Reply"}
            </strong>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={closeForm}
              style={{ fontSize: "12px", padding: "4px 10px" }}
            >
              Close
            </button>
          </div>

          <div style={{ display: "grid", gap: "6px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
              <label className="label" htmlFor={`faq-q-${partnerId}`} style={{ margin: 0 }}>
                Customer Question *
              </label>
              <span style={{ fontSize: "11px", color: "var(--muted)" }}>
                {question.length}/{MAX_QUESTION_LEN}
              </span>
            </div>
            <input
              id={`faq-q-${partnerId}`}
              className="field"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={MAX_QUESTION_LEN}
              placeholder={
                partnerType === "venue"
                  ? "e.g. Do you allow outside catering or generator backup?"
                  : "e.g. What is included in your standard package?"
              }
              required
            />
          </div>

          <div style={{ display: "grid", gap: "6px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
              <label className="label" htmlFor={`faq-a-${partnerId}`} style={{ margin: 0 }}>
                Pre-written Auto-Reply Answer *
              </label>
              <span style={{ fontSize: "11px", color: "var(--muted)" }}>
                {answer.length}/{MAX_ANSWER_LEN}
              </span>
            </div>
            <textarea
              id={`faq-a-${partnerId}`}
              className="field textarea"
              rows={3}
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              maxLength={MAX_ANSWER_LEN}
              placeholder="Write the exact answer customers will receive immediately in chat..."
              required
            />
            {partnerType === "vendor" && <p className="small-note">For prices, include the package name, duration and included equipment.</p>}
          </div>

          <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>
            Do not include phone numbers, Telegram handles, or external bank accounts — direct
            contact unlocks automatically once a booking is confirmed.
          </p>

          <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end", flexWrap: "wrap" }}>
            <button type="button" className="btn btn-secondary" onClick={closeForm}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || !question.trim() || !answer.trim()}
            >
              {saving ? "Saving..." : editingId ? "Save Changes" : "Save FAQ"}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="muted" style={{ margin: 0, fontSize: "13px" }}>
          Loading FAQ auto-replies...
        </p>
      ) : faqs.length === 0 ? (
        <div
          style={{
            padding: "18px",
            borderRadius: "8px",
            background: "var(--paper)",
            border: "1px dashed var(--line)",
            fontSize: "13px",
            color: "var(--muted)",
          }}
        >
          No FAQ auto-replies configured yet. Add common questions you receive regularly so
          customers get instant answers when opening chat.
        </div>
      ) : (
        <div style={{ display: "grid", gap: "10px" }}>
          {faqs.map((faq, idx) => {
            const isBusy = busyId === faq.id;
            return (
              <article
                key={faq.id}
                style={{
                  background: "var(--paper)",
                  border: "1px solid var(--line)",
                  borderRadius: "10px",
                  padding: "14px",
                  display: "grid",
                  gap: "8px",
                  opacity: faq.isActive ? 1 : 0.72,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: "10px",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <strong style={{ fontSize: "14px", color: "var(--ink)" }}>
                      {faq.question}
                    </strong>
                    <span
                      className="pill"
                      style={{
                        fontSize: "11px",
                        fontWeight: 700,
                        background: faq.isActive ? "var(--success-bg)" : "var(--surface)",
                        color: faq.isActive ? "var(--success)" : "var(--muted)",
                        border: "1px solid var(--line)",
                      }}
                    >
                      {faq.isActive ? "Active" : "Paused"}
                    </span>
                  </div>

                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={isBusy || idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      aria-label={`Move "${faq.question}" up`}
                      title="Move up"
                      style={{ padding: "5px 8px", fontSize: "11px" }}
                    >
                      <ArrowUp size={12} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={isBusy || idx === faqs.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      aria-label={`Move "${faq.question}" down`}
                      title="Move down"
                      style={{ padding: "5px 8px", fontSize: "11px" }}
                    >
                      <ArrowDown size={12} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={isBusy}
                      onClick={() => handleToggleActive(faq)}
                      style={{
                        padding: "5px 9px",
                        fontSize: "11px",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                      }}
                    >
                      {faq.isActive ? (
                        <>
                          <PauseCircle size={12} aria-hidden="true" /> Pause
                        </>
                      ) : (
                        <>
                          <PlayCircle size={12} aria-hidden="true" /> Activate
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={isBusy}
                      onClick={() => openEditForm(faq)}
                      style={{
                        padding: "5px 9px",
                        fontSize: "11px",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                      }}
                    >
                      <Edit3 size={12} aria-hidden="true" /> Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={isBusy}
                      onClick={() => handleDelete(faq)}
                      style={{
                        padding: "5px 9px",
                        fontSize: "11px",
                        color: "var(--danger)",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                      }}
                    >
                      <Trash2 size={12} aria-hidden="true" /> Delete
                    </button>
                  </div>
                </div>

                <p
                  style={{
                    margin: 0,
                    fontSize: "13px",
                    color: "var(--ink)",
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {faq.answer}
                </p>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
