"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

export interface GallerySection {
  id: string;
  title: string;
  subtitle?: string;
  photos: string[];
}

interface VenueGalleryModalProps {
  venueName: string;
  sections: GallerySection[];
  initialPhotoUrl?: string | null;
  onClose: () => void;
  fallbackSrc?: string;
}

export function VenueGalleryModal({
  venueName,
  sections,
  initialPhotoUrl = null,
  onClose,
  fallbackSrc,
}: VenueGalleryModalProps) {
  const flatPhotos = useMemo(() => {
    const list: Array<{ url: string; caption: string }> = [];
    for (const sec of sections) {
      sec.photos.forEach((url, idx) => {
        list.push({
          url,
          caption: `${sec.title} · Photo ${idx + 1} of ${sec.photos.length}`,
        });
      });
    }
    return list;
  }, [sections]);

  const [activeIndex, setActiveIndex] = useState<number | null>(() => {
    if (!initialPhotoUrl) return null;
    const found = flatPhotos.findIndex((p) => p.url === initialPhotoUrl);
    return found >= 0 ? found : null;
  });

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (activeIndex !== null) setActiveIndex(null);
        else onClose();
      } else if (activeIndex !== null && flatPhotos.length > 1) {
        if (e.key === "ArrowRight") setActiveIndex((i) => ((i ?? 0) + 1) % flatPhotos.length);
        if (e.key === "ArrowLeft")
          setActiveIndex((i) => ((i ?? 0) - 1 + flatPhotos.length) % flatPhotos.length);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [activeIndex, flatPhotos.length, onClose]);

  const activePhoto = activeIndex !== null ? flatPhotos[activeIndex] : null;

  return (
    <div
      className="vd-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${venueName} photo tour`}
      onClick={onClose}
    >
      <div className="vd-modal-sheet is-wide" onClick={(e) => e.stopPropagation()}>
        <div className="vd-modal-head">
          <div>
            <h2>{activePhoto ? activePhoto.caption : `${venueName} — Photo Tour`}</h2>
            <p>{flatPhotos.length} photos</p>
          </div>
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            {activePhoto && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ fontSize: "12px", padding: "6px 12px" }}
                onClick={() => setActiveIndex(null)}
              >
                All photos
              </button>
            )}
            <button
              type="button"
              className="vd-modal-close"
              onClick={onClose}
              aria-label="Close photo tour"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="vd-modal-body">
          {activePhoto ? (
            <div className="vd-gallery-hero" style={{ aspectRatio: "16 / 10" }}>
              <img
                src={activePhoto.url}
                alt={activePhoto.caption}
                onError={
                  fallbackSrc
                    ? (e) => {
                        if (!e.currentTarget.src.endsWith(fallbackSrc)) {
                          e.currentTarget.src = fallbackSrc;
                        }
                      }
                    : undefined
                }
              />
              {flatPhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    className="vd-gallery-nav is-prev"
                    aria-label="Previous photo"
                    onClick={() =>
                      setActiveIndex((i) => ((i ?? 0) - 1 + flatPhotos.length) % flatPhotos.length)
                    }
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    type="button"
                    className="vd-gallery-nav is-next"
                    aria-label="Next photo"
                    onClick={() => setActiveIndex((i) => ((i ?? 0) + 1) % flatPhotos.length)}
                  >
                    <ChevronRight size={18} />
                  </button>
                </>
              )}
              <span className="vd-gallery-count">
                {(activeIndex ?? 0) + 1} / {flatPhotos.length}
              </span>
            </div>
          ) : (
            sections.map((sec) => (
              <section key={sec.id} className="vd-tour-section">
                <div>
                  <h3 style={{ margin: 0, fontSize: "16px", color: "var(--ink)" }}>{sec.title}</h3>
                  {sec.subtitle && (
                    <p style={{ margin: "2px 0 0", fontSize: "13px", color: "var(--muted)" }}>
                      {sec.subtitle}
                    </p>
                  )}
                </div>
                <div className="vd-tour-grid">
                  {sec.photos.map((url, idx) => (
                    <button
                      key={`${sec.id}-${url}-${idx}`}
                      type="button"
                      className="vd-tour-tile"
                      onClick={() => {
                        const found = flatPhotos.findIndex(
                          (p) => p.url === url && p.caption.startsWith(sec.title)
                        );
                        setActiveIndex(found >= 0 ? found : 0);
                      }}
                    >
                      <img
                        src={url}
                        alt={`${sec.title} photo ${idx + 1}`}
                        loading="lazy"
                        onError={
                          fallbackSrc
                            ? (e) => {
                                if (!e.currentTarget.src.endsWith(fallbackSrc)) {
                                  e.currentTarget.src = fallbackSrc;
                                }
                              }
                            : undefined
                        }
                      />
                    </button>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
