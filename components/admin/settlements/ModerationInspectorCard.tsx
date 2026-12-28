"use client";

import "@/app/styles/admin-bento.css";
import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FlaskConical,
  MessageSquare,
  Plus,
  ShieldAlert,
  Trash2,
  XCircle,
} from "lucide-react";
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

  const [allowlistFlagId, setAllowlistFlagId] = useState<string | null>(null);
  const [allowlistInput, setAllowlistInput] = useState("");

  // Rule builder form
  const [ruleName, setRuleName] = useState("");
  const [ruleType, setRuleType] = useState<"keyword" | "regex" | "allowlist">("keyword");
  const [rulePattern, setRulePattern] = useState("");
  const [ruleAction, setRuleAction] = useState<
    "warn_and_flag" | "redact_and_warn" | "block_message"
  >("warn_and_flag");

  // Live Sandbox
  const [sandboxText, setSandboxText] = useState(
    "Call me on zero nine one one 223344 or t.me/myvenue"
  );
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
    <div className="adm-set-stack">
      <div className="adm-panel">
        <div className="adm-panel-head">
          <div>
            <h3 className="adm-panel-title">
              <MessageSquare size={16} className="adm-set-icon-accent" aria-hidden="true" />
              Platform Chat Inspector — All Venues &amp; Vendors ({chats.length} threads)
            </h3>
            <p className="adm-panel-sub">
              Full visibility across concierge-managed, co-managed, self-managed venues &amp; all vendors to audit contact-leakage patterns and false positives.
            </p>
          </div>
          <label className="adm-set-check-label">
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

        <div className="adm-set-grid-2">
          <div className="adm-set-list is-tight is-scroll">
            {chats.length === 0 ? (
              <p className="adm-set-empty">No chat threads match the filter.</p>
            ) : (
              chats.map((ch) => {
                const isSelected = selectedChat?.threadId === ch.threadId;
                const rowTone = isSelected
                  ? "is-selected"
                  : ch.openFlagsCount > 0
                    ? "is-warning"
                    : "";
                return (
                  <button
                    key={`${ch.threadType}-${ch.threadId}`}
                    type="button"
                    onClick={() => openTranscript(ch)}
                    className={`adm-set-row is-compact adm-set-thread-btn ${rowTone}`}
                  >
                    <div className="adm-set-thread-head">
                      <strong>
                        {ch.partnerName} ({ch.threadType})
                      </strong>
                      {ch.flaggedMessagesCount > 0 && (
                        <span className="adm-pill adm-pill-warning">
                          {ch.flaggedMessagesCount} flagged
                        </span>
                      )}
                    </div>
                    <div className="adm-set-meta-sm">
                      Customer: {ch.customerName} · {ch.managementMode || "vendor"} · {ch.title}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="adm-set-transcript">
            {!selectedChat ? (
              <div className="adm-set-transcript-empty">
                <Eye size={20} aria-hidden="true" />
                <span>Click any conversation to inspect the complete transcript.</span>
              </div>
            ) : loadingChat ? (
              <p className="adm-set-empty">Loading messages…</p>
            ) : (
              <div className="adm-set-list is-tight">
                <strong className="adm-set-title-lg">
                  {selectedChat.partnerName} ↔ {selectedChat.customerName}
                </strong>
                {chatMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`adm-set-msg ${m.moderationFlagged ? "is-flagged" : ""}`}
                  >
                    <div className="adm-set-msg-head">
                      <span>
                        {m.senderId === selectedChat.customerId
                          ? selectedChat.customerName
                          : selectedChat.partnerName}
                      </span>
                      <span>{new Date(m.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="adm-set-msg-body">{m.content}</p>
                    {m.moderationFlagged && (
                      <div className="adm-set-msg-flag">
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

      <div className="adm-set-grid-2">
        <div className="adm-panel">
          <h3 className="adm-panel-title">
            <ShieldAlert size={16} className="adm-set-icon-warning" aria-hidden="true" />
            Anti-Leakage Flagged Queue ({openFlags.length} open · {flags.length} total)
          </h3>
          {flags.length === 0 ? (
            <p className="adm-set-empty">No flagged leakage events yet.</p>
          ) : (
            <div className="adm-set-list is-tight is-scroll">
              {flags.map((f) => (
                <div
                  key={f.id}
                  className={`adm-set-row is-compact ${f.status === "open" ? "is-warning" : ""}`}
                >
                  <div className="adm-set-thread-head">
                    <strong>
                      {f.senderRole} ({f.partnerType})
                    </strong>
                    <span className="adm-pill adm-pill-neutral adm-set-cap">
                      {f.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  <div>&ldquo;{f.messagePreview}&rdquo;</div>
                  <div className="adm-set-meta-sm">
                    Matched: {(f.matchedReasons || []).join(", ")}
                  </div>
                  {f.status === "open" && (
                    <div className="adm-set-actions">
                      <button
                        type="button"
                        className="btn btn-secondary adm-set-btn-xs adm-set-btn-danger"
                        disabled={busyId === `flag-${f.id}`}
                        onClick={() => onReviewFlag(f.id, "confirmed_violation")}
                      >
                        <AlertTriangle size={11} aria-hidden="true" /> Confirm Violation
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary adm-set-btn-xs"
                        disabled={busyId === `flag-${f.id}`}
                        onClick={() => onReviewFlag(f.id, "false_positive")}
                      >
                        <CheckCircle2 size={11} aria-hidden="true" /> False Positive
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary adm-set-btn-xs"
                        disabled={busyId === `flag-${f.id}`}
                        onClick={() => {
                          if (allowlistFlagId === f.id) {
                            setAllowlistFlagId(null);
                            setAllowlistInput("");
                          } else {
                            setAllowlistFlagId(f.id);
                            setAllowlistInput(f.messagePreview.slice(0, 40));
                          }
                        }}
                      >
                        Allowlist Phrase
                      </button>
                    </div>
                  )}
                  {f.status === "open" && allowlistFlagId === f.id && (
                    <div className="adm-set-inline-input">
                      <input
                        className="field adm-set-field-sm adm-set-inline-grow"
                        value={allowlistInput}
                        onChange={(e) => setAllowlistInput(e.target.value)}
                        placeholder="Exact phrase to allowlist (e.g. Hall 200 guests)"
                      />
                      <button
                        type="button"
                        className="btn btn-primary adm-set-btn-xs"
                        disabled={busyId === `flag-${f.id}` || !allowlistInput.trim()}
                        onClick={() => {
                          onReviewFlag(f.id, "false_positive", allowlistInput.trim());
                          setAllowlistFlagId(null);
                          setAllowlistInput("");
                        }}
                      >
                        Save Phrase
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary adm-set-btn-xs"
                        onClick={() => {
                          setAllowlistFlagId(null);
                          setAllowlistInput("");
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="adm-panel">
          <h3 className="adm-panel-title">
            <FlaskConical size={16} className="adm-set-icon-accent" aria-hidden="true" />
            Custom Pattern Builder &amp; Live Sandbox ({rules.length} rules)
          </h3>

          {rules.length > 0 && (
            <div className="adm-set-list is-tight is-scroll-sm">
              {rules.map((r) => (
                <div key={r.id} className="adm-set-row is-compact is-flex">
                  <div>
                    <strong>{r.name}</strong> [{r.ruleType} → {r.action}] <code>{r.pattern}</code>
                    {!r.isActive && " (inactive)"}
                  </div>
                  {isSuperAdmin && (
                    <div className="adm-set-actions">
                      <button
                        type="button"
                        className="btn btn-secondary adm-set-btn-xs"
                        onClick={() => onToggleRule(r.id, !r.isActive)}
                      >
                        {r.isActive ? "Disable" : "Enable"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary adm-set-btn-xs adm-set-btn-danger"
                        onClick={() => onDeleteRule(r.id)}
                        aria-label={`Delete rule ${r.name}`}
                      >
                        <Trash2 size={11} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {isSuperAdmin && (
            <div className="adm-set-divider">
              <div className="adm-set-form-grid is-pair">
                <input
                  className="field adm-set-field-sm"
                  placeholder="Rule name (e.g. Ethiopian Bank Phrase)"
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                />
                <select
                  className="field adm-set-field-sm"
                  value={ruleType}
                  onChange={(e) => setRuleType(e.target.value as any)}
                >
                  <option value="keyword">Keyword</option>
                  <option value="regex">Safe Regex</option>
                  <option value="allowlist">Allowlist Exclusion</option>
                </select>
                <input
                  className="field adm-set-field-sm"
                  placeholder="Pattern / keyword / regex…"
                  value={rulePattern}
                  onChange={(e) => setRulePattern(e.target.value)}
                />
                <select
                  className="field adm-set-field-sm"
                  value={ruleAction}
                  onChange={(e) => setRuleAction(e.target.value as any)}
                >
                  <option value="warn_and_flag">Option C: Deliver + Warn + Flag</option>
                  <option value="redact_and_warn">Mask Match + Deliver + Warn</option>
                  <option value="block_message">Block Message Completely</option>
                </select>
              </div>
              <button
                type="button"
                className="btn btn-primary adm-set-btn-sm"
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
              >
                <Plus size={13} aria-hidden="true" /> Save Moderation Rule (Super Admin)
              </button>
            </div>
          )}

          <div className="adm-set-divider">
            <label className="label adm-set-label" htmlFor="adm-sandbox-input">
              Live Pattern Test Sandbox
            </label>
            <div className="adm-set-inline-input">
              <input
                id="adm-sandbox-input"
                className="field adm-set-field-sm adm-set-inline-grow"
                value={sandboxText}
                onChange={(e) => setSandboxText(e.target.value)}
                placeholder="Type sample message to test rules…"
              />
              <button
                type="button"
                className="btn btn-secondary adm-set-btn-sm"
                disabled={testingSandbox}
                onClick={runSandboxTest}
              >
                {testingSandbox ? "Testing…" : "Test Sample"}
              </button>
            </div>
            {sandboxResult && (
              <div className="adm-set-row is-compact">
                {sandboxResult.error ? (
                  <span className="adm-set-error-text">
                    <XCircle size={12} aria-hidden="true" /> {sandboxResult.error}
                  </span>
                ) : (
                  <div>
                    <strong>Flagged:</strong> {sandboxResult.flagged ? "YES" : "NO"} ·{" "}
                    <strong>Allowed:</strong> {sandboxResult.allowed ? "YES" : "BLOCKED"} ·{" "}
                    <strong>Reasons:</strong> {(sandboxResult.matchedReasons || []).join(", ") || "None"}
                    <div>
                      <strong>Output:</strong> {sandboxResult.finalContent}
                    </div>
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
