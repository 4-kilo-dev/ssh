"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Download, ExternalLink, Paperclip, X } from "lucide-react";

interface ReceiptPreviewLinkProps {
  url: string | null | undefined;
  label?: string;
  icon?: "external" | "paperclip";
  style?: React.CSSProperties;
  className?: string;
}

const LEGACY_RECEIPT_KEY_RE = /receipts\/[0-9a-fA-F-]{36}\/[0-9]+-[a-zA-Z0-9._-]+/;

export function normalizeReceiptUrl(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("data:") || trimmed.startsWith("/api/uploads/receipt/file")) {
    return trimmed;
  }
  const match = LEGACY_RECEIPT_KEY_RE.exec(trimmed);
  if (match) {
    return `/api/uploads/receipt/file?key=${encodeURIComponent(match[0])}`;
  }
  return trimmed;
}

function dataUrlToBlobInfo(dataUrl: string): { blobUrl: string; mime: string } | null {
  const match = /^data:([^;,]+)?(?:;base64)?,([\s\S]+)$/i.exec(dataUrl);
  if (!match) return null;
  const mime = (match[1] || "image/jpeg").toLowerCase();
  try {
    const bin = atob(match[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime });
    return { blobUrl: URL.createObjectURL(blob), mime };
  } catch {
    return null;
  }
}

function getSuggestedFilename(url: string, mime: string): string {
  const match = /([0-9]+-([a-zA-Z0-9._-]+))/.exec(url);
  if (match?.[2]) return match[2];
  if (mime === "application/pdf") return "receipt.pdf";
  if (mime === "image/png") return "receipt.png";
  if (mime === "image/webp") return "receipt.webp";
  return "receipt.jpg";
}

export function ReceiptPreviewLink({
  url,
  label = "Receipt",
  icon = "external",
  style,
  className,
}: ReceiptPreviewLinkProps) {
  const [open, setOpen] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [blobState, setBlobState] = useState<{ blobUrl: string; mime: string } | null>(null);

  const normalizedUrl = useMemo(() => (url ? normalizeReceiptUrl(url) : ""), [url]);

  useEffect(() => {
    if (!open || !normalizedUrl) return;
    setLoadError(false);

    if (normalizedUrl.startsWith("data:")) {
      const info = dataUrlToBlobInfo(normalizedUrl);
      setBlobState(info);
      return () => {
        if (info?.blobUrl) URL.revokeObjectURL(info.blobUrl);
        setBlobState(null);
      };
    }

    setBlobState(null);
    return undefined;
  }, [open, normalizedUrl]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (!url) return null;

  const displayUrl = blobState?.blobUrl || normalizedUrl;
  const inferredMime =
    blobState?.mime ||
    (normalizedUrl.toLowerCase().includes(".pdf") ? "application/pdf" : "image/jpeg");
  const isPdf = inferredMime === "application/pdf";
  const suggestedFilename = getSuggestedFilename(normalizedUrl, inferredMime);

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => setOpen(true)}
        style={{
          background: "transparent",
          border: "none",
          padding: 0,
          cursor: "pointer",
          color: "var(--teal-dark)",
          fontWeight: 600,
          fontSize: "inherit",
          display: "inline-flex",
          alignItems: "center",
          gap: "4px",
          ...style,
        }}
      >
        {icon === "paperclip" ? (
          <>
            <Paperclip size={11} style={{ display: "inline" }} /> {label}
          </>
        ) : (
          <>
            {label} <ExternalLink size={11} style={{ display: "inline" }} />
          </>
        )}
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={label}
            onClick={() => setOpen(false)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.72)",
              zIndex: 9999,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "20px",
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: "#fff",
                borderRadius: "12px",
                width: "100%",
                maxWidth: "780px",
                maxHeight: "90vh",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                boxShadow: "0 24px 60px rgba(0, 0, 0, 0.35)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  padding: "12px 16px",
                  borderBottom: "1px solid var(--line, #e2e8f0)",
                  flexWrap: "wrap",
                }}
              >
                <strong style={{ fontSize: "14px", color: "#0f172a" }}>{label}</strong>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <a
                    href={displayUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary"
                    style={{ fontSize: "12px", padding: "5px 10px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                  >
                    <ExternalLink size={12} /> Open in New Tab
                  </a>
                  <a
                    href={displayUrl}
                    download={suggestedFilename}
                    className="btn btn-secondary"
                    style={{ fontSize: "12px", padding: "5px 10px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                  >
                    <Download size={12} /> Download
                  </a>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="btn btn-secondary"
                    aria-label="Close receipt preview"
                    style={{ fontSize: "12px", padding: "5px 8px", display: "inline-flex", alignItems: "center" }}
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>

              <div
                style={{
                  padding: "16px",
                  background: "#f8fafc",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  minHeight: "260px",
                  maxHeight: "calc(90vh - 60px)",
                  overflow: "auto",
                }}
              >
                {loadError ? (
                  <p style={{ margin: 0, fontSize: "13px", color: "#991b1b", textAlign: "center" }}>
                    Unable to render preview inline. Use <strong>Open in New Tab</strong> or{" "}
                    <strong>Download</strong> above.
                  </p>
                ) : isPdf ? (
                  <iframe
                    src={displayUrl}
                    title={label}
                    style={{
                      width: "100%",
                      height: "70vh",
                      border: "1px solid #e2e8f0",
                      borderRadius: "6px",
                      background: "#fff",
                    }}
                  />
                ) : (
                  <img
                    src={displayUrl}
                    alt={label}
                    onError={() => setLoadError(true)}
                    style={{
                      maxWidth: "100%",
                      maxHeight: "75vh",
                      objectFit: "contain",
                      borderRadius: "6px",
                    }}
                  />
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
