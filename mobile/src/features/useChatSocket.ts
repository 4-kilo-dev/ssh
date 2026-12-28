import { AppState } from "react-native";
import { api, ApiError } from "@/api/client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface ChatSocketEvent {
  type: "ready" | "message.created" | "thread.read" | "payment.updated" | "typing";
  threadKind?: "venue" | "vendor";
  threadId?: string;
  messageId?: string;
  senderId?: string;
  isAutoReply?: boolean;
  isTyping?: boolean;
  ts?: number;
}

interface UseChatSocketOptions {
  enabled?: boolean;
  threadKind?: "venue" | "vendor";
  threadId?: string | null;
  onRefresh?: () => void;
  onEvent?: (event: ChatSocketEvent) => void;
}

const BACKOFF_STEPS_MS = [1000, 2000, 5000, 15000];

export function useChatSocket({
  enabled = true,
  threadKind,
  threadId,
  onRefresh,
  onEvent,
}: UseChatSocketOptions) {
  const [connected, setConnected] = useState(false);
  const [otherPartyTyping, setOtherPartyTyping] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const onRefreshRef = useRef(onRefresh);
  const onEventRef = useRef(onEvent);
  onRefreshRef.current = onRefresh;
  onEventRef.current = onEvent;

  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSentRef = useRef<number>(0);

  const envWsUrl = process.env.EXPO_PUBLIC_WS_URL?.trim() || "";

  useEffect(() => {
    setOtherPartyTyping(false);
    if (!enabled) {
      setConnected(false);
      return;
    }

    let cancelled = false;
    let attempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let hasConnectedOnce = false;

    const clearTypingTimer = () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
    };

    const connect = async () => {
      if (cancelled) return;

      try {
        const params = new URLSearchParams();
        if (threadKind && threadId) {
          params.set("threadKind", threadKind);
          params.set("threadId", threadId);
        }
        const qs = params.toString();
        const tokenData = await api<{ ticket: string; wsUrl?: string }>("/api/auth/ws-token?" + qs);
        const wsUrl = (tokenData?.wsUrl || envWsUrl || "").trim();
        const ticket = tokenData?.ticket;

        if (
          !wsUrl ||
          !ticket ||
          cancelled ||
          (!wsUrl.startsWith("wss://") && !(__DEV__ && wsUrl.startsWith("ws://")))
        ) {
          return;
        }

        const separator = wsUrl.includes("?") ? "&" : "?";
        const socket = new WebSocket(`${wsUrl}${separator}ticket=${encodeURIComponent(ticket)}`);
        wsRef.current = socket;

        socket.onopen = () => {
          if (cancelled) {
            socket.close();
            return;
          }
          setConnected(true);
          attempt = 0;
          if (hasConnectedOnce) {
            onRefreshRef.current?.();
          }
          hasConnectedOnce = true;
        };

        socket.onmessage = (msgEvent) => {
          if (cancelled) return;
          try {
            const data = JSON.parse(String(msgEvent.data)) as ChatSocketEvent;
            onEventRef.current?.(data);

            if (data.type === "typing") {
              if (threadKind && threadId && (data.threadKind !== threadKind || data.threadId !== threadId)) {
                return;
              }
              const active = Boolean(data.isTyping);
              setOtherPartyTyping(active);
              clearTypingTimer();
              if (active) {
                typingTimeoutRef.current = setTimeout(() => {
                  setOtherPartyTyping(false);
                }, 4000);
              }
              return;
            }

            if (
              data.type === "message.created" ||
              data.type === "thread.read" ||
              data.type === "payment.updated"
            ) {
              if (data.type === "message.created") {
                setOtherPartyTyping(false);
                clearTypingTimer();
              }
              onRefreshRef.current?.();
            }
          } catch {
            // Ignore malformed socket frames
          }
        };

        socket.onclose = () => {
          if (wsRef.current === socket) {
            wsRef.current = null;
          }
          setConnected(false);
          setOtherPartyTyping(false);
          if (cancelled) return;

          const delay = BACKOFF_STEPS_MS[Math.min(attempt, BACKOFF_STEPS_MS.length - 1)];
          attempt += 1;
          reconnectTimer = setTimeout(() => {
            connect();
          }, delay);
        };

        socket.onerror = () => {
          // Let onclose handle backoff reconnect
        };
      } catch (err) {
        if (err instanceof ApiError && [401, 403, 404, 503].includes(err.status)) return;
        if (cancelled) return;
        const delay = BACKOFF_STEPS_MS[Math.min(attempt, BACKOFF_STEPS_MS.length - 1)];
        attempt += 1;
        reconnectTimer = setTimeout(() => {
          connect();
        }, delay);
      }
    };

    connect();

    const handleVisibility = () => {
      if (AppState.currentState === "active" && !cancelled) {
        onRefreshRef.current?.();
        if (!wsRef.current && (envWsUrl || hasConnectedOnce)) {
          if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
          }
          attempt = 0;
          connect();
        }
      }
    };

    const subscription = AppState.addEventListener("change", handleVisibility);

    return () => {
      cancelled = true;
      subscription.remove();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      clearTypingTimer();
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setConnected(false);
      setOtherPartyTyping(false);
    };
  }, [enabled, threadKind, threadId, envWsUrl]);

  const sendTyping = useCallback(
    (isTyping: boolean) => {
      const socket = wsRef.current;
      if (!socket || socket.readyState !== WebSocket.OPEN) return;
      if (!threadKind || !threadId) return;

      const now = Date.now();
      if (isTyping && now - lastTypingSentRef.current < 2000) {
        return;
      }
      lastTypingSentRef.current = isTyping ? now : 0;

      try {
        socket.send(
          JSON.stringify({
            type: "typing",
            threadKind,
            threadId,
            isTyping,
          }),
        );
      } catch {
        // Ignore send errors
      }
    },
    [threadKind, threadId],
  );

  return { connected, otherPartyTyping, sendTyping };
}
