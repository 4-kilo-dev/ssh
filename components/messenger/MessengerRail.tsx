"use client";

import React, { useMemo } from "react";
import {
  CheckCheck,
  MessageCircleQuestion,
  MessageSquare,
  Pin,
  RefreshCw,
  Search,
} from "lucide-react";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import {
  formatShortTime,
  getInitials,
  type MessengerFaqConfig,
  type MessengerFilterTab,
  type MessengerThread,
} from "./types";

interface MessengerRailProps<K extends string = string> {
  title: string;
  threads: MessengerThread[];
  selectedThreadId: string | null;
  onSelectThread: (threadId: string) => void;
  filters: ReadonlyArray<MessengerFilterTab<K>>;
  activeFilter: K;
  onFilterChange: (key: K) => void;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  loadingList?: boolean;
  emptyTitle: string;
  onRefresh?: () => void;
  faqConfig?: MessengerFaqConfig | null;
  faqOpen: boolean;
  onToggleFaq: () => void;
}

export function MessengerRail<K extends string = string>({
  title,
  threads,
  selectedThreadId,
  onSelectThread,
  filters,
  activeFilter,
  onFilterChange,
  searchQuery,
  onSearchChange,
  loadingList = false,
  emptyTitle,
  onRefresh,
  faqConfig,
  faqOpen,
  onToggleFaq,
}: MessengerRailProps<K>) {
  const { attentionItems, otherItems } = useMemo(() => {
    const attention: MessengerThread[] = [];
    const others: MessengerThread[] = [];
    for (const thread of threads) {
      if (thread.needsAttention || (thread.unreadCount ?? 0) > 0) {
        attention.push(thread);
      } else {
        others.push(thread);
      }
    }
    return { attentionItems: attention, otherItems: others };
  }, [threads]);

  const totalCount = filters.find((f) => f.key === "all")?.count ?? threads.length;

  const renderThreadRow = (thread: MessengerThread) => {
    const isSelected = selectedThreadId === thread.id;
    const hasUnread = (thread.unreadCount ?? 0) > 0;
    const timeLabel = formatShortTime(thread.timestamp);

    return (
      <button
        key={thread.id}
        type="button"
        className={`msg-row${isSelected ? " is-selected" : ""}${hasUnread ? " is-unread" : ""}`}
        onClick={() => onSelectThread(thread.id)}
        aria-pressed={isSelected}
      >
        <div className="msg-avatar" aria-hidden="true">
          {getInitials(thread.customerName)}
          <span className={`msg-avatar-status is-${thread.statusTone}`} />
        </div>

        <div className="msg-row-body">
          <div className="msg-row-top">
            <span className="msg-row-name">{thread.customerName}</span>
            {timeLabel && <span className="msg-row-time">{timeLabel}</span>}
          </div>
          <div className="msg-row-preview-line">
            <span className="msg-row-preview">{thread.preview}</span>
            {hasUnread ? (
              <span className="msg-unread-dot" aria-label={`${thread.unreadCount} unread`}>
                {thread.unreadCount}
              </span>
            ) : thread.lastFromPartner ? (
              <CheckCheck size={14} className="msg-read-tick" aria-hidden="true" />
            ) : null}
          </div>
        </div>
      </button>
    );
  };

  return (
    <aside className="msg-rail" aria-label="Conversations">
      <div className="msg-rail-head">
        <div className="msg-rail-title-wrap">
          <h1 className="msg-rail-title">{title}</h1>
          <span className="msg-count-badge">{totalCount}</span>
        </div>
        <div className="msg-rail-head-actions">
          {onRefresh && (
            <button
              type="button"
              className="msg-head-icon-btn"
              onClick={onRefresh}
              title="Refresh conversations"
              aria-label="Refresh conversations"
            >
              <RefreshCw size={14} aria-hidden="true" />
            </button>
          )}
          {faqConfig?.partnerId && (
            <button
              type="button"
              className="msg-faq-btn"
              aria-expanded={faqOpen}
              onClick={onToggleFaq}
            >
              <MessageCircleQuestion size={13} aria-hidden="true" />
              <span>FAQ</span>
            </button>
          )}
        </div>
      </div>

      <div className="msg-rail-search">
        <div className="msg-search-box">
          <Search size={14} className="msg-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="msg-search-input"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search"
            aria-label="Search conversations"
          />
        </div>

        <div
          className="msg-filter-row"
          role="tablist"
          aria-label="Filter conversations by status"
        >
          {filters.map(({ key, label, count }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeFilter === key}
              className={`msg-filter-pill${activeFilter === key ? " active" : ""}`}
              onClick={() => onFilterChange(key)}
            >
              <span>{label}</span>
              <span>{count}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="msg-rail-list">
        {loadingList ? (
          <div style={{ padding: "16px" }}>
            <LoadingSkeleton label="Loading conversations…" rows={4} compact />
          </div>
        ) : threads.length === 0 ? (
          <div className="msg-empty-pane" style={{ padding: "32px 16px" }}>
            <MessageSquare size={22} aria-hidden="true" />
            <p>{emptyTitle}</p>
          </div>
        ) : (
          <>
            {attentionItems.length > 0 && (
              <>
                <div className="msg-rail-section-label">
                  <Pin size={12} aria-hidden="true" />
                  <span>Needs Attention</span>
                </div>
                {attentionItems.map(renderThreadRow)}
              </>
            )}

            {otherItems.length > 0 && (
              <>
                <div className="msg-rail-section-label">
                  <MessageSquare size={12} aria-hidden="true" />
                  <span>All Messages</span>
                </div>
                {otherItems.map(renderThreadRow)}
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
