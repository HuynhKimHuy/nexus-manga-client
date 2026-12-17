"use client";

import Image from "next/image";
import { memo, useState } from "react";

export const ReaderImage = memo(function ReaderImage({
  src,
  page,
  title,
  eager = false,
  initialRatio = 764 / 1200,
  fetchPriority = "auto",
  onLoad,
  onDimensions,
}: {
  src: string;
  page: number;
  title: string;
  eager?: boolean;
  initialRatio?: number;
  fetchPriority?: "high" | "low" | "auto";
  onLoad?: () => void;
  onDimensions?: (width: number, height: number) => void;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [ratio, setRatio] = useState(initialRatio);
  return (
    <div
      className={`mr-image ${loaded ? "is-loaded" : ""}`}
      style={
        { aspectRatio: ratio, "--page-ratio": ratio } as React.CSSProperties
      }
      data-reader-page={page + 1}
    >
      {failed ? (
        <div className="mr-image-error" role="status">
          <span>Không tải được trang {page + 1}</span>
          <button
            type="button"
            onClick={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          >
            Tải lại ảnh
          </button>
        </div>
      ) : (
        <>
          {!loaded && (
            <div
              className="mr-image-loading"
              role="status"
              aria-label={`Đang tải trang ${page + 1}`}
            >
              <span>Trang {page + 1}</span>
            </div>
          )}
          <Image
            key={attempt}
            unoptimized
            src={src}
            alt={`${title} — Trang ${page + 1}`}
            fill
            sizes="100vw"
            loading={eager ? "eager" : "lazy"}
            decoding="async"
            fetchPriority={fetchPriority}
            draggable={false}
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget;
              if (naturalWidth && naturalHeight) {
                setRatio(naturalWidth / naturalHeight);
                onDimensions?.(naturalWidth, naturalHeight);
              }
              setLoaded(true);
              onLoad?.();
            }}
            onError={() => {
              setFailed(true);
              onLoad?.();
            }}
          />
        </>
      )}
    </div>
  );
});
