"use client";

import React from "react";
import { Grid2x2 } from "lucide-react";

interface ListingPhotoMosaicProps {
  mosaicRef: React.RefObject<HTMLDivElement | null>;
  photos: string[];
  title: string;
  totalPhotoCount: number;
  onOpenPhoto: (url: string | null) => void;
  fallbackSrc?: string;
}

export function ListingPhotoMosaic({
  mosaicRef,
  photos,
  title,
  totalPhotoCount,
  onOpenPhoto,
  fallbackSrc,
}: ListingPhotoMosaicProps) {
  return (
    <div id="photos" ref={mosaicRef} className="vd-mosaic-wrap">
      <div className="vd-mosaic" data-count={photos.length}>
        {photos.map((url, idx) => (
          <button
            key={`${url}-${idx}`}
            type="button"
            className="vd-mosaic-item"
            onClick={() => onOpenPhoto(url)}
            aria-label={`View ${title} photo ${idx + 1}`}
          >
            <img
              src={url}
              alt={`${title} photo ${idx + 1}`}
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
      <button
        type="button"
        className="vd-show-all-btn"
        onClick={() => onOpenPhoto(null)}
      >
        <Grid2x2 size={15} aria-hidden="true" />
        Show all {totalPhotoCount} photos
      </button>
    </div>
  );
}
