"use client";

import React, { useRef } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCheck,
  CheckCircle2,
  Coins,
  MessageSquare,
  PanelRight,
  Paperclip,
  Phone,
  Send,
  Tag,
  X,
  XCircle,
} from "lucide-react";
import { ReceiptPreviewLink } from "@/components/ReceiptPreviewLink";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { AutoReplyBadge } from "@/components/ChatFaqChips";
import { useChatAutoScroll } from "@/lib/useChatAutoScroll";
import { formatETB } from "@/lib/format";
import {
  dayKey,
  formatBubbleTime,
  formatDateDivider,
  getInitials,
  type MessengerMessage,
  type MessengerPendingPayment,
  type MessengerThread,
} from "./types";

interface MessengerChatCanvasProps {
  locale: "en" | "am";
  partnerName?: string | null;
  activeThread: MessengerThread;
  messages: MessengerMessage[];
  loadingMessages?: boolean;
  headerSubtitle?: React.ReactNode;
  headerBadgesSlot?: React.ReactNode;
  topBannerSlot?: React.ReactNode;
  feedback?: { type: "success" | "error"; text: string } | null;
  moderationBanner?: string | null;
  hideModeration?: boolean;
  pendingPayments: MessengerPendingPayment[];
  canVerifyPayments?: boolean;
  busyPaymentId?: string | null;
  onVerifyPayment?: (paymentId: string, action: "approve" | "reject") => void;
  renderPendingPaymentAction?: (payment: MessengerPendingPayment) => React.ReactNode;
  renderQuoteAction?: (message: MessengerMessage) => React.ReactNode;
  otherPartyTyping?: boolean;
  quickReplies: ReadonlyArray<string>;
  moderationReminderText: string;
  composerAboveSlot?: React.ReactNode;
  infoOpen: boolean;
  onToggleInfo: () => void;
  onMobileBack: () => void;
  replyContent: string;
  setReplyContent: (val: string) => void;
  onTypingChange?: (typing: boolean) => void;
  onSend: (e: React.FormEvent) => void | Promise<void>;
  sending?: boolean;
  canCompose?: boolean;
  composerDisabledReason?: string;
  allowQuote?: boolean;
  showQuote: boolean;
  onToggleQuote: () => void;
  onCloseQuote: () => void;
  quoteInputRef: React.RefObject<HTMLInputElement | null>;
  quotedTotalEtb?: string;
  setQuotedTotalEtb?: (val: string) => void;
  quotedDepositEtb?: string;
  setQuotedDepositEtb?: (val: string) => void;
  quoteExtraSlot?: React.ReactNode;
  attachmentUrl?: string | null;
  onUploadAttachment?: (file: File) => void | Promise<void>;
  onClearAttachment?: () => void;
  uploadingAttachment?: boolean;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
}

export function MessengerChatCanvas({
  locale,
  partnerName,
  activeThread,
  messages,
  loadingMessages = false,
  headerSubtitle,
  headerBadgesSlot,
  topBannerSlot,
  feedback,
  moderationBanner,
  hideModeration = false,
  pendingPayments,
  canVerifyPayments = true,
  busyPaymentId = null,
  onVerifyPayment,
  renderPendingPaymentAction,
  renderQuoteAction,
  otherPartyTyping = false,
  quickReplies,
  moderationReminderText,
  composerAboveSlot,
  infoOpen,
  onToggleInfo,
  onMobileBack,
  replyContent,
  setReplyContent,
  onTypingChange,
  onSend,
  sending = false,
  canCompose = true,
  composerDisabledReason,
  allowQuote = false,
  showQuote,
  onToggleQuote,
  onCloseQuote,
  quoteInputRef,
  quotedTotalEtb = "",
  setQuotedTotalEtb,
  quotedDepositEtb = "",
  setQuotedDepositEtb,
  quoteExtraSlot,
  attachmentUrl = null,
  onUploadAttachment,
  onClearAttachment,
  uploadingAttachment = false,
  textareaRef,
}: MessengerChatCanvasProps) {
  const formRef = useRef<HTMLFormElement | null>(null);
  const {
    containerRef: messagesContainerRef,
    onScroll: handleMessagesScroll,
    scrollToBottom,
  } = useChatAutoScroll({
    threadId: activeThread.id,
    messageCount: messages.length,
    lastMessageKey: messages[messages.length - 1]?.id ?? null,
  });

  const customerInitials = getInitials(activeThread.customerName);
  const partnerInitials = getInitials(partnerName || "You");
  const hasAlerts =
    Boolean(feedback) ||
    Boolean(moderationBanner && !hideModeration) ||
    pendingPayments.length > 0;

  const syncTextareaHeight = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyContent.trim() || sending || uploadingAttachment || !canCompose) return;
    await onSend(e);
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    onCloseQuote();
    scrollToBottom("smooth");
  };

  return (
    <div className="msg-canvas">
      <header className="msg-chat-head">
        <div className="msg-chat-person">
          <button
            type="button"
            className="msg-back-btn"
            onClick={onMobileBack}
            aria-label="Back to conversations"
          >
            <ArrowLeft size={16} aria-hidden="true" />
          </button>
          <div className="msg-avatar is-sm" aria-hidden="true">
            {customerInitials}
            <span className={`msg-avatar-status is-${activeThread.statusTone}`} />
          </div>
          <div className="msg-chat-meta">
            <div className="msg-chat-title">
              <h2>{activeThread.customerName}</h2>
              {headerBadgesSlot}
            </div>
            <div className="msg-chat-sub">
              {otherPartyTyping ? (
                <span className="msg-typing-sub">{activeThread.customerName} is typing…</span>
              ) : (
                headerSubtitle ?? (
                  <>
                    <span>{activeThread.eventDate || "Flexible date"}</span>
                    <span>·</span>
                    <span>{activeThread.statusLabel}</span>
                  </>
                )
              )}
            </div>
          </div>
        </div>

        <div className="msg-chat-actions">
          {activeThread.customerPhone && (
            <a
              href={`tel:${activeThread.customerPhone}`}
              className="msg-head-icon-btn"
              title={`Call ${activeThread.customerPhone}`}
              aria-label={`Call ${activeThread.customerName}`}
            >
              <Phone size={16} aria-hidden="true" />
            </a>
          )}
          <button
            type="button"
            className={`msg-head-icon-btn${infoOpen ? " is-active" : ""}`}
            onClick={onToggleInfo}
            title={infoOpen ? "Hide info panel" : "Show info panel"}
            aria-label="Toggle info panel"
            aria-expanded={infoOpen}
          >
            <PanelRight size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      {(hasAlerts || topBannerSlot) && (
        <div className="msg-alerts">
          {topBannerSlot}

          {feedback && (
            <div
              className={`msg-banner ${feedback.type === "error" ? "is-error" : "is-success"}`}
              role="status"
            >
              <span>{feedback.text}</span>
            </div>
          )}

          {moderationBanner && !hideModeration && (
            <div className="msg-banner is-warning" role="alert">
              <div className="msg-banner-main">
                <AlertTriangle
                  size={16}
                  style={{ flexShrink: 0, marginTop: "2px" }}
                  aria-hidden="true"
                />
                <span>{moderationBanner}</span>
              </div>
            </div>
          )}

          {pendingPayments.length > 0 && (
            <section className="msg-pending-box" aria-label="Pending customer transfers">
              <h3 className="msg-pending-head">
                <Coins size={16} aria-hidden="true" />
                Pending Customer Transfers ({pendingPayments.length})
              </h3>
              {pendingPayments.map((p) => (
                <div key={p.id} className="msg-pending-row">
                  <div>
                    <strong className="msg-tabular">{formatETB(p.amountEtb, locale)}</strong> (
                    {String(p.provider).toUpperCase()}) · Ref: <code>{p.referenceCode}</code>
                    {p.isDisputed ? " · DISPUTED / ESCALATED TO OPS" : ""}
                    {p.agreedTotalEtb ? (
                      <>
                        {" · Agreed: "}
                        <span className="msg-tabular">
                          {formatETB(p.agreedTotalEtb, locale)}
                        </span>
                      </>
                    ) : null}
                    {p.receiptImageUrl && (
                      <>
                        {" · "}
                        <ReceiptPreviewLink url={p.receiptImageUrl} label="Receipt" />
                      </>
                    )}
                  </div>
                  {renderPendingPaymentAction ? (
                    <div className="msg-pending-actions">{renderPendingPaymentAction(p)}</div>
                  ) : canVerifyPayments && onVerifyPayment ? (
                    <div className="msg-pending-actions">
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busyPaymentId === p.id}
                        onClick={() => onVerifyPayment(p.id, "approve")}
                      >
                        <CheckCircle2 size={14} aria-hidden="true" /> Confirm Paid
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busyPaymentId === p.id}
                        onClick={() => onVerifyPayment(p.id, "reject")}
                      >
                        <XCircle size={14} aria-hidden="true" /> Reject
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
            </section>
          )}
        </div>
      )}

      <div ref={messagesContainerRef} onScroll={handleMessagesScroll} className="msg-stream">
        <div className="msg-stream-inner">
          {loadingMessages && messages.length === 0 ? (
            <div className="msg-empty-pane">
              <LoadingSkeleton label="Loading messages…" rows={4} compact />
            </div>
          ) : messages.length === 0 ? (
            <div className="msg-empty-pane">
              <MessageSquare size={24} aria-hidden="true" />
              <p>No messages yet. Say hello or send a quote below.</p>
            </div>
          ) : (
            messages.map((m, idx) => {
              const prev = idx > 0 ? messages[idx - 1] : null;
              const next = idx < messages.length - 1 ? messages[idx + 1] : null;
              const currentDay = dayKey(m.createdAt);
              const showDateDivider = !prev || dayKey(prev.createdAt) !== currentDay;
              const isGrouped = Boolean(
                prev && !showDateDivider && prev.isPartnerSender === m.isPartnerSender
              );
              const isLastInRun = Boolean(
                !next ||
                  dayKey(next.createdAt) !== currentDay ||
                  next.isPartnerSender !== m.isPartnerSender
              );
              return (
                <React.Fragment key={m.id}>
                  {showDateDivider && (
                    <div className="msg-date-divider">
                      <span>{formatDateDivider(m.createdAt)}</span>
                    </div>
                  )}
                  <div
                    className={`msg-group ${m.isPartnerSender ? "is-partner" : "is-customer"}${
                      isGrouped ? " is-grouped" : ""
                    }`}
                  >
                    <div className="msg-avatar-slot" aria-hidden="true">
                      {isLastInRun && (
                        <div
                          className={`msg-avatar is-xs${m.isPartnerSender ? " is-partner" : ""}`}
                        >
                          {m.isPartnerSender ? partnerInitials : customerInitials}
                        </div>
                      )}
                    </div>

                    <div className="msg-col">
                      <div
                        className={`msg-bubble ${m.isPartnerSender ? "is-partner" : "is-customer"}${
                          m.moderationFlagged ? " is-flagged" : ""
                        }`}
                      >
                        {!isGrouped && (
                          <span className="msg-bubble-author">
                            {m.senderName}
                            {m.isAutoReply && <AutoReplyBadge />}
                          </span>
                        )}
                        <p className="msg-bubble-text">{m.content}</p>
                        {m.quotedTotalEtb ? (
                          <div className="msg-quote-box msg-tabular">
                            <div className="msg-quote-copy">
                              <strong>Official Price Quote:</strong> Total{" "}
                              {formatETB(m.quotedTotalEtb, locale)}
                              {m.quotedDepositEtb
                                ? ` · Deposit ${formatETB(m.quotedDepositEtb, locale)}`
                                : ""}
                            </div>
                            {renderQuoteAction ? renderQuoteAction(m) : null}
                          </div>
                        ) : null}
                        {m.attachmentUrl && (
                          <ReceiptPreviewLink
                            url={m.attachmentUrl}
                            label="View Attachment"
                            icon="paperclip"
                            style={{ fontSize: "12px", fontWeight: 500 }}
                          />
                        )}
                        {m.moderationFlagged && !hideModeration && (
                          <div className="msg-mod-warn">{moderationReminderText}</div>
                        )}
                      </div>

                      {isLastInRun && (
                        <span className="msg-ext-time msg-tabular">
                          <span>{formatBubbleTime(m.createdAt)}</span>
                          {m.isPartnerSender && (
                            <CheckCheck size={13} className="msg-read-tick" aria-hidden="true" />
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                </React.Fragment>
              );
            })
          )}

          {otherPartyTyping && (
            <div className="msg-group is-customer" role="status" aria-label="Customer is typing">
              <div className="msg-avatar-slot" aria-hidden="true">
                <div className="msg-avatar is-xs">{customerInitials}</div>
              </div>
              <div className="msg-typing-bubble">
                <span className="msg-typing-dot" />
                <span className="msg-typing-dot" />
                <span className="msg-typing-dot" />
              </div>
            </div>
          )}
        </div>
      </div>

      {composerAboveSlot && (
        <div className="msg-composer-above">
          <div className="msg-composer-above-inner">{composerAboveSlot}</div>
        </div>
      )}

      {canCompose &&
        !replyContent.trim() &&
        activeThread.statusTone !== "declined" &&
        quickReplies.length > 0 && (
          <div className="msg-quick-replies" aria-label="Quick replies">
            <div className="msg-quick-replies-inner">
              {quickReplies.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="msg-quick-chip"
                  onClick={() => {
                    setReplyContent(preset);
                    textareaRef.current?.focus();
                  }}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        )}

      <form ref={formRef} onSubmit={handleFormSubmit} className="msg-composer-wrap">
        <div className="msg-composer-inner">
          {showQuote && allowQuote && setQuotedTotalEtb && setQuotedDepositEtb && (
            <div className="msg-quote-drawer">
              {quoteExtraSlot ? <div className="msg-quote-full">{quoteExtraSlot}</div> : null}
              <div>
                <label className="label" htmlFor="msg-quote-total">
                  Total Agreed Quote (ETB)
                </label>
                <input
                  ref={quoteInputRef}
                  id="msg-quote-total"
                  type="number"
                  className="field"
                  value={quotedTotalEtb}
                  onChange={(e) => setQuotedTotalEtb(e.target.value)}
                  placeholder="e.g. 50000"
                />
              </div>
              <div>
                <label className="label" htmlFor="msg-quote-deposit">
                  Requested Deposit (ETB)
                </label>
                <input
                  id="msg-quote-deposit"
                  type="number"
                  className="field"
                  value={quotedDepositEtb}
                  onChange={(e) => setQuotedDepositEtb(e.target.value)}
                  placeholder="e.g. 15000"
                />
              </div>
            </div>
          )}

          {attachmentUrl && (
            <div className="msg-attach-chip">
              <Paperclip size={12} aria-hidden="true" />
              <span>Attachment ready</span>
              {onClearAttachment && (
                <button
                  type="button"
                  className="msg-attach-remove"
                  aria-label="Remove attachment"
                  onClick={onClearAttachment}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          <div className="msg-composer-pill">
            {onUploadAttachment && (
              <label
                className={`msg-icon-btn${attachmentUrl ? " is-active" : ""}`}
                title={uploadingAttachment ? "Uploading…" : "Attach file"}
                aria-label="Attach file"
              >
                <Paperclip size={17} aria-hidden="true" />
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  hidden
                  disabled={!canCompose}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void onUploadAttachment(f);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
            )}

            {allowQuote && (
              <button
                type="button"
                className={`msg-quote-toggle${showQuote ? " is-active" : ""}`}
                disabled={!canCompose}
                onClick={onToggleQuote}
              >
                <Tag size={13} aria-hidden="true" />
                <span>Quote</span>
              </button>
            )}

            <textarea
              ref={textareaRef}
              rows={1}
              className="msg-textarea"
              value={replyContent}
              disabled={!canCompose}
              onChange={(e) => {
                setReplyContent(e.target.value);
                syncTextareaHeight(e.target);
                onTypingChange?.(Boolean(e.target.value.trim()));
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  formRef.current?.requestSubmit();
                }
              }}
              onBlur={() => onTypingChange?.(false)}
              placeholder={
                !canCompose && composerDisabledReason
                  ? composerDisabledReason
                  : "Write a message… (Enter to send)"
              }
              aria-label="Message"
            />

            <button
              type="submit"
              className="msg-send-btn"
              disabled={!canCompose || sending || uploadingAttachment || !replyContent.trim()}
              aria-label={sending ? "Sending" : "Send message"}
              title="Send message"
            >
              <Send size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
