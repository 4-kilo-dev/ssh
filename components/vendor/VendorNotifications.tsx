"use client";

import React, { useEffect, useState } from "react";
import { ArrowRight, Bell, Check, Search } from "lucide-react";
import { Link } from "@/lib/nav";
import { useDemo } from "@/lib/store";
import { t } from "@/lib/i18n";
import { ListState } from "@/components/StatePatterns";
import { Heading } from "./shared";

interface NotificationItem {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string | null;
  readAt: string | null;
  createdAt: string;
}

export function VendorNotifications() {
  const { locale } = useDemo();
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [query, setQuery] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "unread">("all");

  const loadNotifications = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/notifications?limit=50");
      if (res.ok) {
        const data = await res.json();
        setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
        setUnread(typeof data.unread === "number" ? data.unread : 0);
      }
    } catch {
      // Ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadNotifications();
  }, []);

  const markAllRead = async () => {
    const res = await fetch("/api/notifications/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      setUnread(0);
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() }))
      );
    }
  };

  const filtered = notifications.filter((item) => {
    if (filterMode === "unread" && item.readAt) return false;
    return `${item.title} ${item.body}`.toLowerCase().includes(query.toLowerCase());
  });

  return (
    <div className="adm-bento vnd-stack vendor-content-page vendor-notifications-page">
      <Heading
        title={t("notificationsTitle", locale)}
        description={
          unread > 0
            ? `${unread} unread notification${unread === 1 ? "" : "s"}`
            : "Updates on inquiries, reviews, and billing."
        }
        actions={
          unread > 0 ? (
            <button type="button" className="btn btn-secondary" onClick={markAllRead}>
              <Check size={15} aria-hidden="true" /> Mark all as read
            </button>
          ) : null
        }
      />

      <div className="vnd-filter-bar">
        <div className="mgr-subtabs" role="tablist" aria-label="Filter notifications">
          <button
            type="button"
            role="tab"
            aria-selected={filterMode === "all"}
            className={`mgr-subtab ${filterMode === "all" ? "active" : ""}`}
            onClick={() => setFilterMode("all")}
          >
            <span>All</span>
            <span className="mgr-subtab-count">{notifications.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filterMode === "unread"}
            className={`mgr-subtab ${filterMode === "unread" ? "active" : ""}`}
            onClick={() => setFilterMode("unread")}
          >
            <span>Unread</span>
            <span className="mgr-subtab-count">{unread}</span>
          </button>
        </div>

        <div className="vnd-search-wrap">
          <Search size={15} className="vnd-search-icon" aria-hidden="true" />
          <input
            id="vendor-notice-search"
            type="search"
            className="field vnd-search-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("searchPlaceholder", locale)}
            aria-label={t("search", locale)}
          />
        </div>
      </div>

      <ListState
        locale={locale}
        items={filtered.length}
        loading={loading}
        noResults={Boolean(query) || filterMode === "unread"}
        emptyKey="emptyNotifications"
      >
        <div className="vnd-notice-list">
          {filtered.map((item) => {
            const isUnread = !item.readAt;
            return (
              <article
                className={`vnd-notice-row ${isUnread ? "is-unread" : ""}`}
                key={item.id}
              >
                <span className="vnd-notice-icon" aria-hidden="true">
                  <Bell size={16} />
                </span>
                <div className="vnd-notice-body">
                  <div className="vnd-notice-head">
                    <h2>{item.title}</h2>
                    <span className="vnd-muted vnd-tabular" style={{ fontSize: "12px" }}>
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p>{item.body}</p>
                  {(isUnread || item.href) && (
                    <div className="vnd-notice-foot">
                      {isUnread && (
                        <span className="adm-pill adm-pill-accent">
                          <span className="vnd-notice-dot" aria-hidden="true" /> Unread
                        </span>
                      )}
                      {item.href && (
                        <Link className="vnd-inline-link" href={item.href}>
                          Open <ArrowRight size={13} aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </ListState>
    </div>
  );
}
