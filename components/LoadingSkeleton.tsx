"use client";

export function LoadingSkeleton({
  label = "Loading…",
  rows = 4,
  compact = false,
}: {
  label?: string;
  rows?: number;
  compact?: boolean;
}) {
  return (
    <section className={`skeleton-loading-card${compact ? " skeleton-loading-card-compact" : ""}`} role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="skeleton-loading-heading">
        <span className="skeleton-loading-avatar" />
        <span className="skeleton-loading-title" />
      </div>
      <span className="skeleton-loading-subtitle" />
      <div className="skeleton-loading-rows" aria-hidden="true">
        {Array.from({ length: rows }, (_, index) => <span className="skeleton-loading-row" key={index} />)}
      </div>
    </section>
  );
}
