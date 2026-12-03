"use client";

import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Eye, FlaskConical, MessageSquare, Plus, ShieldAlert, Trash2, XCircle } from "lucide-react";
import type {
  AdminChatThreadSummary,
  ModerationFlagRecord,
  ModerationRuleRecord,
} from "./types";

interface ModerationInspectorCardProps {
  chats: AdminChatThreadSummary[];
  flags: ModerationFlagRecord[];
  rules: ModerationRuleRecord[];
  isSuperAdmin: boolean;
  busyId: string | null;
  onRefreshChats: (flaggedOnly: boolean) => void;
  onReviewFlag: (
    flagId: string,
    status: "confirmed_violation" | "false_positive",
    allowlistPhrase?: string
  ) => void;
  onCreateRule: (payload: {
    name: string;
    ruleType: "keyword" | "regex" | "allowlist";
    pattern: string;
    action: "warn_and_flag" | "redact_and_warn" | "block_message";
    description?: string;
  }) => void;
  onToggleRule: (ruleId: string, isActive: boolean) => void;
  onDeleteRule: (ruleId: string) => void;
}

export function ModerationInspectorCard({
  chats,
  flags,
  rules,
  isSuperAdmin,
  busyId,
  onRefreshChats,
  onReviewFlag,
  onCreateRule,
  onToggleRule,
  onDeleteRule,
}: ModerationInspectorCardProps) {
  const [flaggedOnlyFilter, setFlaggedOnlyFilter] = useState(false);
  const [selectedChat, setSelectedChat] = useState<AdminChatThreadSummary | null>(null);
  const [chatMessages, setChatMessages] = useState<any[]>([]);
  const [loadingChat, setLoadingChat] = useState(false);

  // Rule builder form
  const [ruleName, setRuleName] = useState("");
  const [ruleType, setRuleType] = useState<"keyword" | "regex" | "allowlist">("keyword");
  const [rulePattern, setRulePattern] = useState("");
  const [ruleAction, setRuleAction] = useState<"warn_and_flag" | "redact_and_warn" | "block_message">("warn_and_flag");

  // Live Sandbox
  const [sandboxText, setSandboxText] = useState("Call me on zero nine one one 223344 or t.me/myvenue");
  const [sandboxResult, setSandboxResult] = useState<any | null>(null);
  const [testingSandbox, setTestingSandbox] = useState(false);

  const openTranscript = async (chat: AdminChatThreadSummary) => {
    setSelectedChat(chat);
    setLoadingChat(true);
    try {
      const url =
        chat.threadType === "venue"
          ? `/api/inquiries/${encodeURIComponent(chat.threadId)}`
          : `/api/vendor-inquiries/${encodeURIComponent(chat.threadId)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setChatMessages(Array.isArray(data.messages) ? data.messages : []);
      } else {
        setChatMessages([]);
      }
    } catch {
      setChatMessages([]);
    } finally {
      setLoadingChat(false);
    }
  };

  const runSandboxTest = async () => {
    setTestingSandbox(true);
    try {
      const res = await fetch("/api/admin/moderation/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sampleText: sandboxText,
          draftRuleType: rulePattern.trim() ? ruleType : undefined,
          draftPattern: rulePattern.trim() || undefined,
          draftAction: ruleAction,
        }),
      });
      const data = await res.json();
      setSandboxResult(data.result || { error: data.error });
    } catch {
      setSandboxResult({ error: "Failed to run sandbox" });
    } finally {
      setTestingSandbox(false);
    }
  };

  const openFlags = flags.filter((f) => f.status === "open");

  return (
    <div style={{ display: "grid", gap: "16px" }}>
      {/* All Venue & Vendor Chats Inspector (ops_admin & super_admin across ALL modes) */}
      <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px", display: "grid", gap: "12px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
              <MessageSquare size={16} style={{ color: "var(--teal)" }} />
              Platform Chat Inspector — All Venues &amp; Vendors ({chats.length} threads)
            </h3>
            <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--muted)" }}>
              Full visibility across concierge-managed, co-managed, self-managed venues &amp; all vendors to audit contact-leakage patterns and false positives.
            </p>
          </div>
          <label style={{ fontSize: "12px", display: "flex", alignItems: "center", gap: "5px" }}>
            <input
              type="checkbox"
              checked={flaggedOnlyFilter}
              onChange={(e) => {
                setFlaggedOnlyFilter(e.target.checked);
                onRefreshChats(e.target.checked);
              }}
            />
            Flagged Threads Only
          </label>
        </div>

        <div className="kpi-grid-2">
          <div style={{ display: "grid", gap: "6px", maxHeight: "300px", overflowY: "auto", alignContent: "start" }}>
            {chats.length === 0 ? (
              <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>No chat threads match the filter.</p>
            ) : (
              chats.map((ch) => (
                <button
                  key={`${ch.threadType}-${ch.threadId}`}
                  type="button"
                  onClick={() => openTranscript(ch)}
                  style={{
                    textAlign: "left",
                    padding: "8px 10px",
                    borderRadius: "8px",
                    border: `1px solid ${selectedChat?.threadId === ch.threadId ? "var(--teal)" : ch.openFlagsCount > 0 ? "#f59e0b" : "var(--line)"}`,
                    background: selectedChat?.threadId === ch.threadId ? "var(--teal-soft)" : "var(--paper)",
                    cursor: "pointer",
                    display: "grid",
                    gap: "3px",
                    fontSize: "12px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "6px" }}>
                    <strong>
                      {ch.partnerName} ({ch.threadType})
                    </strong>
                    {ch.flaggedMessagesCount > 0 && (
                      <span className="pill" style={{ background: "#fef3c7", color: "#92400e", fontSize: "10px" }}>
                        {ch.flaggedMessagesCount} flagged
                      </span>
                    )}
                  </div>
                  <div style={{ color: "var(--muted)", fontSize: "11px" }}>
                    Customer: {ch.customerName} · {ch.managementMode || "vendor"} · {ch.title}
                  </div>
                </button>
              ))
            )}
          </div>

          <div style={{ padding: "12px", borderRadius: "8px", background: "var(--paper)", border: "1px solid var(--line)", minHeight: "240px", maxHeight: "300px", overflowY: "auto" }}>
            {!selectedChat ? (
              <div style={{ textAlign: "center", color: "var(--muted)", fontSize: "12px", paddingTop: "60px" }}>
                <Eye size={20} style={{ margin: "0 auto 6px", opacity: 0.5 }} />
                Click any conversation to inspect the complete transcript.
              </div>
            ) : loadingChat ? (
              <p style={{ fontSize: "12px", color: "var(--muted)" }}>Loading messages...</p>
            ) : (
              <div style={{ display: "grid", gap: "8px" }}>
                <strong style={{ fontSize: "13px" }}>
                  {selectedChat.partnerName} ↔ {selectedChat.customerName}
                </strong>
                {chatMessages.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      padding: "8px",
                      borderRadius: "6px",
                      background: "#fff",
                      border: `1px solid ${m.moderationFlagged ? "#f59e0b" : "var(--line)"}`,
                      fontSize: "12px",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px", color: "var(--muted)" }}>
                      <span>{m.senderId === selectedChat.customerId ? selectedChat.customerName : selectedChat.partnerName}</span>
                      <span>{new Date(m.createdAt).toLocaleString()}</span>
                    </div>
                    <p style={{ margin: "4px 0 0", whiteSpace: "pre-wrap" }}>{m.content}</p>
                    {m.moderationFlagged && (
                      <div style={{ marginTop: "4px", fontSize: "10px", color: "#92400e" }}>
                        Flagged: {m.moderationReason || m.moderationWarningCode || "leakage_pattern"}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Flagged Messages Triage + Custom Rule Builder & Sandbox */}
      <div className="kpi-grid-2">
        <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px", display: "grid", gap: "10px", alignContent: "start" }}>
          <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
            <ShieldAlert size={16} style={{ color: "#d97706" }} />
            Anti-Leakage Flagged Queue ({openFlags.length} open · {flags.length} total)
          </h3>
          {flags.length === 0 ? (
            <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>No flagged leakage events yet.</p>
          ) : (
            <div style={{ display: "grid", gap: "8px", maxHeight: "340px", overflowY: "auto" }}>
              {flags.map((f) => (
                <div
                  key={f.id}
                  style={{
                    padding: "10px",
                    borderRadius: "8px",
                    border: `1px solid ${f.status === "open" ? "#fcd34d" : "var(--line)"}`,
                    background: f.status === "open" ? "#fffbeb" : "#fafbf9",
                    fontSize: "12px",
                    display: "grid",
                    gap: "6px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "6px" }}>
                    <strong>
                      {f.senderRole} ({f.partnerType})
                    </strong>
                    <span className="pill" style={{ fontSize: "10px" }}>{f.status.replace(/_/g, " ")}</span>
                  </div>
                  <div style={{ color: "var(--ink)" }}>"{f.messagePreview}"</div>
                  <div style={{ fontSize: "11px", color: "var(--muted)" }}>
                    Matched: {(f.matchedReasons || []).join(", ")}
                  </div>
                  {f.status === "open" && (
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busyId === `flag-${f.id}`}
                        onClick={() => onReviewFlag(f.id, "confirmed_violation")}
                        style={{ fontSize: "11px", padding: "3px 8px", color: "#b91c1c" }}
                      >
                        <AlertTriangle size={11} /> Confirm Violation
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busyId === `flag-${f.id}`}
                        onClick={() => onReviewFlag(f.id, "false_positive")}
                        style={{ fontSize: "11px", padding: "3px 8px" }}
                      >
                        <CheckCircle2 size={11} /> False Positive
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busyId === `flag-${f.id}`}
                        onClick={() => {
                          const phrase = window.prompt("Exact phrase to add to allowlist (e.g. Hall 200 guests):", f.messagePreview.slice(0, 40));
                          if (phrase && phrase.trim()) {
                            onReviewFlag(f.id, "false_positive", phrase.trim());
                          }
                        }}
                        style={{ fontSize: "11px", padding: "3px 8px" }}
                      >
                        Allowlist Phrase
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px", display: "grid", gap: "12px", alignContent: "start" }}>
          <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
            <FlaskConical size={16} style={{ color: "var(--teal)" }} />
            Custom Pattern Builder &amp; Live Sandbox ({rules.length} rules)
          </h3>

          {rules.length > 0 && (
            <div style={{ display: "grid", gap: "6px", maxHeight: "170px", overflowY: "auto" }}>
              {rules.map((r) => (
                <div
                  key={r.id}
                  style={{
                    padding: "7px 10px",
                    borderRadius: "6px",
                    border: "1px solid var(--line)",
                    background: "var(--paper)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "11px",
                  }}
                >
                  <div>
                    <strong>{r.name}</strong> [{r.ruleType} → {r.action}] <code>{r.pattern}</code>
                    {!r.isActive && " (inactive)"}
                  </div>
                  {isSuperAdmin && (
                    <div style={{ display: "flex", gap: "4px" }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => onToggleRule(r.id, !r.isActive)}
                        style={{ fontSize: "10px", padding: "2px 6px" }}
                      >
                        {r.isActive ? "Disable" : "Enable"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => onDeleteRule(r.id)}
                        style={{ fontSize: "10px", padding: "2px 6px", color: "#b91c1c" }}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {isSuperAdmin && (
            <div style={{ display: "grid", gap: "8px", paddingTop: "8px", borderTop: "1px dashed var(--line)" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                <input
                  className="field"
                  style={{ fontSize: "12px" }}
                  placeholder="Rule name (e.g. Ethiopian Bank Phrase)"
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                />
                <select className="field" style={{ fontSize: "12px" }} value={ruleType} onChange={(e) => setRuleType(e.target.value as any)}>
                  <option value="keyword">Keyword</option>
                  <option value="regex">Safe Regex</option>
                  <option value="allowlist">Allowlist Exclusion</option>
                </select>
                <input
                  className="field"
                  style={{ fontSize: "12px" }}
                  placeholder="Pattern / keyword / regex..."
                  value={rulePattern}
                  onChange={(e) => setRulePattern(e.target.value)}
                />
                <select className="field" style={{ fontSize: "12px" }} value={ruleAction} onChange={(e) => setRuleAction(e.target.value as any)}>
                  <option value="warn_and_flag">Option C: Deliver + Warn + Flag</option>
                  <option value="redact_and_warn">Mask Match + Deliver + Warn</option>
                  <option value="block_message">Block Message Completely</option>
                </select>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busyId === "new-rule" || !ruleName.trim() || !rulePattern.trim()}
                onClick={() => {
                  onCreateRule({
                    name: ruleName.trim(),
                    ruleType,
                    pattern: rulePattern.trim(),
                    action: ruleAction,
                  });
                  setRuleName("");
                  setRulePattern("");
                }}
                style={{ fontSize: "12px" }}
              >
                <Plus size={13} /> Save Moderation Rule (Super Admin)
              </button>
            </div>
          )}

          <div style={{ display: "grid", gap: "6px", paddingTop: "8px", borderTop: "1px dashed var(--line)" }}>
            <label className="label" style={{ fontSize: "11px" }}>Live Pattern Test Sandbox</label>
            <div style={{ display: "flex", gap: "6px" }}>
              <input
                className="field"
                style={{ flex: 1, fontSize: "12px" }}
                value={sandboxText}
                onChange={(e) => setSandboxText(e.target.value)}
                placeholder="Type sample message to test rules..."
              />
              <button
                type="button"
                className="btn btn-secondary"
                disabled={testingSandbox}
                onClick={runSandboxTest}
                style={{ fontSize: "12px" }}
              >
                {testingSandbox ? "Testing..." : "Test Sample"}
              </button>
            </div>
            {sandboxResult && (
              <div style={{ padding: "8px", borderRadius: "6px", background: "var(--paper)", border: "1px solid var(--line)", fontSize: "11px" }}>
                {sandboxResult.error ? (
                  <span style={{ color: "#b91c1c" }}><XCircle size={12} style={{ display: "inline" }} /> {sandboxResult.error}</span>
                ) : (
                  <div>
                    <strong>Flagged:</strong> {sandboxResult.flagged ? "YES" : "NO"} ·{" "}
                    <strong>Allowed:</strong> {sandboxResult.allowed ? "YES" : "BLOCKED"} ·{" "}
                    <strong>Reasons:</strong> {(sandboxResult.matchedReasons || []).join(", ") || "None"}
                    <div><strong>Output:</strong> {sandboxResult.finalContent}</div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
