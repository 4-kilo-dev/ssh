"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { MessageSquare, X } from "lucide-react";
import { PartnerFaqManager } from "@/components/PartnerFaqManager";
import { MessengerRail } from "./MessengerRail";
import { MessengerChatCanvas } from "./MessengerChatCanvas";
import { MessengerInfoPanel } from "./MessengerInfoPanel";
import type {
  MessengerFaqConfig,
  MessengerFilterTab,
  MessengerInfoRow,
  MessengerMessage,
  MessengerPendingPayment,
  MessengerThread,
} from "./types";
import "@/app/styles/messenger.css";

export interface PartnerMessengerProps<K extends string = string> {
  locale: "en" | "am";
  title: string;
  partnerName?: string | null;
  topStripSlot?: React.ReactNode;

  // Rail
  threads: MessengerThread[];
  selectedThreadId: string | null;
  onSelectThread: (threadId: string) => void;
  filters: ReadonlyArray<MessengerFilterTab<K>>;
  activeFilter: K;
  onFilterChange: (key: K) => void;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  loadingList?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyActionsSlot?: React.ReactNode;
  onRefresh?: () => void;
  faqConfig?: MessengerFaqConfig | null;
  initialFaqOpen?: boolean;
  initialMobileChatOpen?: boolean;

  // Active Chat
  activeThread: MessengerThread | null;
  messages: MessengerMessage[];
  loadingMessages?: boolean;
  headerSubtitle?: React.ReactNode;
  headerBadgesSlot?: React.ReactNode;
  topBannerSlot?: React.ReactNode;
  feedback?: { type: "success" | "error"; text: string } | null;
  moderationBanner?: string | null;
  hideModeration?: boolean;
  pendingPayments?: MessengerPendingPayment[];
  canVerifyPayments?: boolean;
  busyPaymentId?: string | null;
  onVerifyPayment?: (paymentId: string, action: "approve" | "reject") => void;
  renderPendingPaymentAction?: (payment: MessengerPendingPayment) => React.ReactNode;
  renderQuoteAction?: (message: MessengerMessage) => React.ReactNode;
  otherPartyTyping?: boolean;
  quickReplies?: ReadonlyArray<string>;
  moderationReminderText?: string;
  composerAboveSlot?: React.ReactNode;

  // Composer
  replyContent: string;
  setReplyContent: (val: string) => void;
  onTypingChange?: (typing: boolean) => void;
  onSend: (e: React.FormEvent) => void | Promise<void>;
  sending?: boolean;
  canCompose?: boolean;
  composerDisabledReason?: string;
  allowQuote?: boolean;
  quotedTotalEtb?: string;
  setQuotedTotalEtb?: (val: string) => void;
  quotedDepositEtb?: string;
  setQuotedDepositEtb?: (val: string) => void;
  quoteExtraSlot?: React.ReactNode;
  attachmentUrl?: string | null;
  onUploadAttachment?: (file: File) => void | Promise<void>;
  onClearAttachment?: () => void;
  uploadingAttachment?: boolean;
  onAfterSendReset?: () => void;

  // Right Info Panel
  infoTitle?: string;
  infoIdBadgeText?: string;
  infoEventRows?: ReadonlyArray<MessengerInfoRow>;
  infoBrief?: string | null;
  infoDealContent?: React.ReactNode;
  extraMediaUrls?: ReadonlyArray<string>;
  infoActionsSlot?: React.ReactNode;
  showQuoteButtonInInfo?: boolean;
}

export function PartnerMessenger<K extends string = string>({
  locale,
  title,
  partnerName,
  topStripSlot,
  threads,
  selectedThreadId,
  onSelectThread,
  filters,
  activeFilter,
  onFilterChange,
  searchQuery,
  onSearchChange,
  loadingList = false,
  emptyTitle = "No conversations yet",
  emptyDescription = "When event hosts message you, conversations will open here.",
  emptyActionsSlot,
  onRefresh,
  faqConfig,
  initialFaqOpen = false,
  initialMobileChatOpen = false,
  activeThread,
  messages,
  loadingMessages = false,
  headerSubtitle,
  headerBadgesSlot,
  topBannerSlot,
  feedback,
  moderationBanner,
  hideModeration = false,
  pendingPayments = [],
  canVerifyPayments = true,
  busyPaymentId = null,
  onVerifyPayment,
  renderPendingPaymentAction,
  renderQuoteAction,
  otherPartyTyping = false,
  quickReplies = [],
  moderationReminderText = "Partner Agreement Reminder: Exchanging off-platform contact details before confirmation violates your Addis Gathering Partner Agreement.",
  composerAboveSlot,
  replyContent,
  setReplyContent,
  onTypingChange,
  onSend,
  sending = false,
  canCompose = true,
  composerDisabledReason,
  allowQuote = false,
  quotedTotalEtb = "",
  setQuotedTotalEtb,
  quotedDepositEtb = "",
  setQuotedDepositEtb,
  quoteExtraSlot,
  attachmentUrl = null,
  onUploadAttachment,
  onClearAttachment,
  uploadingAttachment = false,
  infoTitle = "Lead Info",
  infoIdBadgeText,
  infoEventRows = [],
  infoBrief,
  infoDealContent,
  extraMediaUrls = [],
  infoActionsSlot,
  showQuoteButtonInInfo = true,
}: PartnerMessengerProps<K>) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const quoteInputRef = useRef<HTMLInputElement | null>(null);
  const [infoOpen, setInfoOpen] = useState(true);
  const [mobileShowChat, setMobileShowChat] = useState(initialMobileChatOpen);
  const [showQuote, setShowQuote] = useState(false);
  const [faqOpen, setFaqOpen] = useState(initialFaqOpen);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 1180) {
      setInfoOpen(false);
    }
  }, []);

  useEffect(() => {
    if (initialFaqOpen) setFaqOpen(true);
  }, [initialFaqOpen]);

  useEffect(() => {
    if (initialMobileChatOpen) setMobileShowChat(true);
  }, [initialMobileChatOpen]);

  useEffect(() => {
    setShowQuote(false);
    if (textareaRef.current) textareaRef.current.style.height = "auto";
  }, [selectedThreadId]);

  const sharedMedia = useMemo(() => {
    const urls = new Set<string>();
    for (const m of messages) {
      if (m.attachmentUrl) urls.add(m.attachmentUrl);
    }
    for (const p of pendingPayments) {
      if (p.receiptImageUrl) urls.add(p.receiptImageUrl);
    }
    for (const u of extraMediaUrls) {
      if (u) urls.add(u);
    }
    return Array.from(urls);
  }, [messages, pendingPayments, extraMediaUrls]);

  const openQuoteComposer = () => {
    setShowQuote(true);
    setTimeout(() => quoteInputRef.current?.focus(), 40);
  };

  return (
    <div className="msg-fullbleed-page">
      {topStripSlot ? <div className="msg-top-strip">{topStripSlot}</div> : null}

      <div
        className={`msg-app${infoOpen && activeThread ? " has-info" : ""}${
          mobileShowChat ? " is-chat-open" : ""
        }`}
      >
        <MessengerRail
          title={title}
          threads={threads}
          selectedThreadId={selectedThreadId}
          onSelectThread={(id) => {
            onSelectThread(id);
            setMobileShowChat(true);
          }}
          filters={filters}
          activeFilter={activeFilter}
          onFilterChange={onFilterChange}
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          loadingList={loadingList}
          emptyTitle={emptyTitle}
          onRefresh={onRefresh}
          faqConfig={faqConfig}
          faqOpen={faqOpen}
          onToggleFaq={() => setFaqOpen((prev) => !prev)}
        />

        {activeThread ? (
          <MessengerChatCanvas
            locale={locale}
            partnerName={partnerName}
            activeThread={activeThread}
            messages={messages}
            loadingMessages={loadingMessages}
            headerSubtitle={headerSubtitle}
            headerBadgesSlot={headerBadgesSlot}
            topBannerSlot={topBannerSlot}
            feedback={feedback}
            moderationBanner={moderationBanner}
            hideModeration={hideModeration}
            pendingPayments={pendingPayments}
            canVerifyPayments={canVerifyPayments}
            busyPaymentId={busyPaymentId}
            onVerifyPayment={onVerifyPayment}
            renderPendingPaymentAction={renderPendingPaymentAction}
            renderQuoteAction={renderQuoteAction}
            otherPartyTyping={otherPartyTyping}
            quickReplies={quickReplies}
            moderationReminderText={moderationReminderText}
            composerAboveSlot={composerAboveSlot}
            infoOpen={infoOpen}
            onToggleInfo={() => setInfoOpen((prev) => !prev)}
            onMobileBack={() => setMobileShowChat(false)}
            replyContent={replyContent}
            setReplyContent={setReplyContent}
            onTypingChange={onTypingChange}
            onSend={onSend}
            sending={sending}
            canCompose={canCompose}
            composerDisabledReason={composerDisabledReason}
            allowQuote={allowQuote}
            showQuote={showQuote}
            onToggleQuote={() => setShowQuote((v) => !v)}
            onCloseQuote={() => setShowQuote(false)}
            quoteInputRef={quoteInputRef}
            quotedTotalEtb={quotedTotalEtb}
            setQuotedTotalEtb={setQuotedTotalEtb}
            quotedDepositEtb={quotedDepositEtb}
            setQuotedDepositEtb={setQuotedDepositEtb}
            quoteExtraSlot={quoteExtraSlot}
            attachmentUrl={attachmentUrl}
            onUploadAttachment={onUploadAttachment}
            onClearAttachment={onClearAttachment}
            uploadingAttachment={uploadingAttachment}
            textareaRef={textareaRef}
          />
        ) : (
          <div className="msg-canvas">
            <div className="msg-empty-pane">
              <MessageSquare size={28} aria-hidden="true" />
              <h3>{threads.length === 0 ? emptyTitle : "Select a conversation"}</h3>
              <p>
                {threads.length === 0
                  ? emptyDescription
                  : "Pick someone on the left to chat, send price quotes, and confirm transfers."}
              </p>
              {threads.length === 0 && emptyActionsSlot ? (
                <div className="msg-empty-actions">{emptyActionsSlot}</div>
              ) : null}
            </div>
          </div>
        )}

        {infoOpen && activeThread && (
          <MessengerInfoPanel
            locale={locale}
            title={infoTitle}
            idBadgeText={infoIdBadgeText}
            activeThread={activeThread}
            infoEventRows={infoEventRows}
            infoBrief={infoBrief}
            infoDealContent={infoDealContent}
            sharedMedia={sharedMedia}
            showQuoteButton={Boolean(
              showQuoteButtonInInfo &&
                allowQuote &&
                canCompose &&
                activeThread.statusTone !== "declined"
            )}
            onOpenQuote={openQuoteComposer}
            infoActionsSlot={infoActionsSlot}
            onClose={() => setInfoOpen(false)}
          />
        )}

        {faqConfig?.partnerId && faqOpen && (
          <section id="faq-auto-replies" className="msg-faq-drawer" aria-label="FAQ Auto-Replies">
            <div className="msg-faq-drawer-head">
              <h3>Chat FAQ Auto-Replies</h3>
              <button
                type="button"
                className="msg-icon-btn"
                onClick={() => setFaqOpen(false)}
                aria-label="Close FAQ drawer"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="msg-faq-drawer-body">
              <PartnerFaqManager
                partnerType={faqConfig.partnerType}
                partnerId={faqConfig.partnerId}
                partnerName={faqConfig.partnerName}
                listingPriceRange={faqConfig.listingPriceRange}
              />
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
