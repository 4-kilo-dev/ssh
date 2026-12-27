"use client";

import { useEffect, useState, useTransition } from "react";

/**
 * Debounces a search input string and wraps the committed query update in
 * `useTransition` so typing stays responsive across large admin tables/lists.
 */
export function useDebouncedSearch(delayMs = 150, onDebouncedChange?: () => void) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const handle = window.setTimeout(() => {
      startTransition(() => {
        setDebouncedQuery(searchInput.trim().toLowerCase());
        onDebouncedChange?.();
      });
    }, delayMs);
    return () => window.clearTimeout(handle);
    // onDebouncedChange intentionally omitted so inline callbacks don't reset the timer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput, delayMs]);

  return { searchInput, setSearchInput, debouncedQuery, isPending };
}
