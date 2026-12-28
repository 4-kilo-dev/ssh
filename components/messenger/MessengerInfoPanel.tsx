"use client";

import React from "react";
import { CalendarDays, Image as ImageIcon, Tag, Wallet, X } from "lucide-react";
import { ReceiptPreviewLink } from "@/components/ReceiptPreviewLink";
import { StatusBadge } from "@/components/StatusBadge";
import {
  getInitials,
  isImageUrl,
  type MessengerInfoRow,
  type MessengerThread,
} from "./types";

interface MessengerInfoPanelProps {
  locale: "en" | "am";
  title: string;
  idBadgeText?: string;
  activeThread: MessengerThread;
  infoEventRows: ReadonlyArray<MessengerInfoRow>;
  infoBrief?: string | null;
  infoDealContent?: React.ReactNode;
  sharedMedia: ReadonlyArray<string>;
  showQuoteButton: boolean;
  onOpenQuote: () => void;
  infoActionsSlot?: React.ReactNode;
  onClose: () => void;
}

export function MessengerInfoPanel({
  locale,
  title,
  idBadgeText,
  activeThread,
  infoEventRows,
  infoBrief,
  infoDealContent,
  sharedMedia,
  showQuoteButton,
  onOpenQuote,
  infoActionsSlot,
  onClose,
}: MessengerInfoPanelProps) {
  return (
    <aside className="msg-info-panel" aria-label={title}>
      <div className="msg-info-head">
        <h3>{title}</h3>
        <button
          type="button"
          className="msg-icon-btn"
          onClick={onClose}
          aria-label={`Close ${title.toLowerCase()}`}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="msg-info-scroll">
        <div className="msg-info-hero">
          <div className="msg-avatar is-lg" aria-hidden="true">
            {getInitials(activeThread.customerName)}
          </div>
          <h4>{activeThread.customerName}</h4>
          <StatusBadge status={activeThread.statusLabel} locale={locale} />
          <span className="msg-tabular" style={{ fontSize: "11.5px", color: "var(--muted)" }}>
            {idBadgeText || `Lead #${String(activeThread.id).slice(0, 8)}`}
          </span>
        </div>

        {(infoEventRows.length > 0 || infoBrief) && (
          <div className="msg-info-section">
            <span className="msg-info-section-title">
              <CalendarDays size={13} aria-hidden="true" /> Event Details
            </span>
            {infoEventRows.length > 0 && (
              <div className="msg-kv-list">
                {infoEventRows.map((row) => (
                  <div className="msg-kv-row" key={row.label}>
                    <span className="msg-kv-label">{row.label}</span>
                    <span className={`msg-kv-value${row.tabular ? " msg-tabular" : ""}`}>
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {infoBrief ? <p className="msg-info-brief">{infoBrief}</p> : null}
          </div>
        )}

        {infoDealContent && (
          <div className="msg-info-section">
            <span className="msg-info-section-title">
              <Wallet size={13} aria-hidden="true" /> Deal &amp; Availability
            </span>
            {infoDealContent}
          </div>
        )}

        <div className="msg-info-section">
          <span className="msg-info-section-title">
            <ImageIcon size={13} aria-hidden="true" /> Shared Media ({sharedMedia.length})
          </span>
          {sharedMedia.length === 0 ? (
            <p style={{ margin: 0, fontSize: "12.5px", color: "var(--muted)" }}>
              Attachments and payment receipts will appear here.
            </p>
          ) : (
            <>
              <div className="msg-media-grid">
                {sharedMedia
                  .filter(isImageUrl)
                  .slice(0, 6)
                  .map((url, idx) => (
                    <a key={url} href={url} target="_blank" rel="noreferrer">
                      <img
                        src={url}
                        alt={`Shared file ${idx + 1}`}
                        className="msg-media-thumb"
                      />
                    </a>
                  ))}
              </div>
              {sharedMedia
                .filter((u) => !isImageUrl(u))
                .map((url, idx) => (
                  <ReceiptPreviewLink
                    key={url}
                    url={url}
                    label={`Document ${idx + 1}`}
                    icon="paperclip"
                    style={{ fontSize: "12px" }}
                  />
                ))}
            </>
          )}
        </div>

        {(infoActionsSlot || showQuoteButton) && (
          <div className="msg-info-section">
            {showQuoteButton && (
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: "100%" }}
                onClick={onOpenQuote}
              >
                <Tag size={14} aria-hidden="true" /> Send Price Quote
              </button>
            )}
            {infoActionsSlot}
          </div>
        )}
      </div>
    </aside>
  );
}
