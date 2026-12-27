"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "@/lib/nav";

interface ListingShelfProps {
  title: string;
  href: string;
  children: React.ReactNode;
}

export function ListingShelf({ title, href, children }: ListingShelfProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const updateEdges = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateEdges();
    const el = trackRef.current;
    if (!el) return;
    const onResize = () => updateEdges();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [updateEdges, children]);

  const scrollByPage = (dir: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const distance = Math.max(260, Math.round(el.clientWidth * 0.82));
    el.scrollBy({ left: dir * distance, behavior: "smooth" });
  };

  return (
    <section className="ab-shelf" aria-label={title}>
      <header className="ab-shelf-header">
        <Link href={href} className="ab-shelf-title-link">
          <h2>{title}</h2>
          <span className="ab-shelf-more" aria-hidden="true">
            <ArrowRight size={14} />
          </span>
        </Link>
        <div className="ab-shelf-arrows">
          <button
            type="button"
            className="ab-arrow-btn"
            aria-label={`Scroll ${title} left`}
            disabled={!canPrev}
            onClick={() => scrollByPage(-1)}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ab-arrow-btn"
            aria-label={`Scroll ${title} right`}
            disabled={!canNext}
            onClick={() => scrollByPage(1)}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div
        ref={trackRef}
        className="ab-shelf-track"
        onScroll={updateEdges}
      >
        {children}
      </div>
    </section>
  );
}
