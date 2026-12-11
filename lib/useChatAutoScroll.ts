"use client";

import { useCallback, useEffect, useRef } from "react";

interface UseChatAutoScrollOptions {
  threadId?: string | null;
  messageCount: number;
  lastMessageKey?: string | number | null;
}

/**
 * Keeps a scrollable chat message container pinned to the latest message
 * on initial load, thread switch, send, or incoming messages when near the bottom.
 */
export function useChatAutoScroll({
  threadId,
  messageCount,
  lastMessageKey,
}: UseChatAutoScrollOptions) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const prevThreadIdRef = useRef<string | null | undefined>(threadId);
  const prevCountRef = useRef(0);

  const onScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 140;
  }, []);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    isNearBottomRef.current = true;
    requestAnimationFrame(() => {
      const el = containerRef.current;
      if (!el) return;
      if (behavior === "auto") {
        el.scrollTop = el.scrollHeight;
      } else {
        el.scrollTo({ top: el.scrollHeight, behavior });
      }
    });
  }, []);

  useEffect(() => {
    const threadChanged = prevThreadIdRef.current !== threadId;
    if (threadChanged) {
      prevThreadIdRef.current = threadId;
      prevCountRef.current = 0;
      isNearBottomRef.current = true;
    }

    const wasEmpty = prevCountRef.current === 0 && messageCount > 0;
    const hasNewMessages = messageCount > prevCountRef.current;
    prevCountRef.current = messageCount;

    if (messageCount === 0) return;

    if (threadChanged || wasEmpty) {
      scrollToBottom("auto");
    } else if (hasNewMessages && isNearBottomRef.current) {
      scrollToBottom("smooth");
    }
  }, [threadId, messageCount, lastMessageKey, scrollToBottom]);

  return { containerRef, onScroll, scrollToBottom };
}
