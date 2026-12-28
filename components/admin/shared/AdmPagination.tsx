"use client";

import React from "react";

interface AdmPaginationProps {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  noun: string;
  ariaLabel: string;
  onPageChange: (nextPage: number) => void;
}

export const AdmPagination = React.memo(function AdmPagination({
  page,
  totalPages,
  totalItems,
  pageSize,
  noun,
  ariaLabel,
  onPageChange,
}: AdmPaginationProps) {
  if (totalItems <= pageSize) return null;

  const safePage = Math.min(Math.max(1, page), totalPages);
  const pageStart = (safePage - 1) * pageSize;
  const pageEnd = Math.min(pageStart + pageSize, totalItems);

  return (
    <div className="adm-pagination" aria-label={ariaLabel}>
      <span className="adm-mono">
        Showing {pageStart + 1}–{pageEnd} of {totalItems} {noun}
      </span>
      <div style={{ display: "inline-flex", gap: "8px", alignItems: "center" }}>
        <button
          type="button"
          className="adm-action-btn"
          style={{ fontSize: "11.5px", padding: "5px 12px" }}
          disabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
        >
          Previous
        </button>
        <span className="adm-mono">
          Page {safePage} of {totalPages}
        </span>
        <button
          type="button"
          className="adm-action-btn"
          style={{ fontSize: "11.5px", padding: "5px 12px" }}
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
        >
          Next
        </button>
      </div>
    </div>
  );
});
