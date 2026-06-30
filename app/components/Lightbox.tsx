import { useEffect, useRef, useState } from "react";

interface Props {
  photos: { url: string; id?: number }[];
  idx: number | null;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSelect: (i: number) => void;
  onLikePhoto?: (photoId: number) => void;
}

function LbImage({ src }: { src: string }) {
  const [loaded, setLoaded] = useState(false);
  const ref = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setLoaded(false);
    // Neighbors are preloaded, so the image is usually cached and can finish
    // before onLoad attaches — catch the already-complete case directly.
    const el = ref.current;
    if (el && el.complete && el.naturalWidth > 0) setLoaded(true);
  }, [src]);

  return (
    <img
      ref={ref}
      key={src}
      src={src}
      alt=""
      className={`lb-img ${loaded ? "loaded" : ""}`}
      referrerPolicy="no-referrer"
      onLoad={() => setLoaded(true)}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

type Burst = { key: number; x: number; y: number };

export default function Lightbox({ photos, idx, onClose, onPrev, onNext, onSelect, onLikePhoto }: Props) {
  const isOpen = idx !== null;
  const total = photos.length;
  const thumbsRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const lastTap = useRef(0);
  const burstKey = useRef(0);
  const [bursts, setBursts] = useState<Burst[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") onPrev();
      else if (e.key === "ArrowRight") onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose, onPrev, onNext]);

  // Preload neighbors
  useEffect(() => {
    if (idx === null) return;
    [idx - 1, idx + 1].forEach((i) => {
      if (i >= 0 && i < photos.length) {
        const im = new Image();
        im.referrerPolicy = "no-referrer";
        im.src = photos[i].url;
      }
    });
  }, [idx, photos]);

  // Keep the active thumbnail centered in the strip
  useEffect(() => {
    if (idx === null) return;
    const el = thumbsRef.current?.children[idx] as HTMLElement | undefined;
    el?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [idx]);

  // Like the current photo and spawn a heart at (x, y) relative to the stage.
  const likeAt = (x: number, y: number) => {
    const photoId = idx !== null ? photos[idx]?.id : undefined;
    if (photoId != null && onLikePhoto) onLikePhoto(photoId);
    setBursts((b) => [...b, { key: burstKey.current++, x, y }]);
  };

  // Touch swipe → prev/next; double-tap → like
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    // horizontal swipe
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0) onNext();
      else onPrev();
      lastTap.current = 0;
      return;
    }

    // tap (negligible movement) → detect double-tap
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      const now = performance.now();
      if (now - lastTap.current < 300) {
        const rect = stageRef.current?.getBoundingClientRect();
        likeAt(t.clientX - (rect?.left ?? 0), t.clientY - (rect?.top ?? 0));
        lastTap.current = 0;
      } else {
        lastTap.current = now;
      }
    }
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    likeAt(e.clientX - rect.left, e.clientY - rect.top);
  };

  const counter =
    idx !== null
      ? `${String(idx + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`
      : "";

  return (
    <div className={`lightbox ${isOpen ? "open" : ""}`} onClick={onClose}>
      <div className="lb-header" onClick={(e) => e.stopPropagation()}>
        <span>{counter}</span>
        <button className="lb-close" onClick={onClose} aria-label="关闭">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M2 2L12 12M12 2L2 12" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <div
        className="lb-stage"
        ref={stageRef}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onDoubleClick={onDoubleClick}
      >
        {isOpen && idx !== null && <LbImage src={photos[idx].url} />}

        {bursts.map((b) => (
          <span
            key={b.key}
            className="lb-heart"
            style={{ left: b.x, top: b.y }}
            onAnimationEnd={() => setBursts((list) => list.filter((x) => x.key !== b.key))}
            aria-hidden="true"
          >
            <svg width="64" height="64" viewBox="0 0 24 24">
              <path
                d="M12 21s-7.5-4.6-10-9.2C.7 9.1 1.6 5.6 4.7 4.5c2-.7 4 .1 5.1 1.8l.2.3.2-.3c1.1-1.7 3.1-2.5 5.1-1.8 3.1 1.1 4 4.6 2.7 7.3C19.5 16.4 12 21 12 21z"
                fill="currentColor"
              />
            </svg>
          </span>
        ))}

        <button
          className="lb-nav prev"
          onClick={(e) => { e.stopPropagation(); onPrev(); }}
          disabled={idx === 0}
          aria-label="上一张"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
            <path d="M10 2L4 8L10 14" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        <button
          className="lb-nav next"
          onClick={(e) => { e.stopPropagation(); onNext(); }}
          disabled={idx === total - 1}
          aria-label="下一张"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
            <path d="M6 2L12 8L6 14" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      <div className="lb-footer" onClick={(e) => e.stopPropagation()}>
        {isOpen && (
          <div className="lb-thumbs" ref={thumbsRef}>
            {photos.map((p, i) => (
              <button
                key={i}
                type="button"
                className={`lb-thumb ${i === idx ? "active" : ""}`}
                onClick={() => onSelect(i)}
                aria-label={`第 ${i + 1} 张`}
                aria-current={i === idx}
              >
                <img src={p.url} alt="" referrerPolicy="no-referrer" loading="lazy" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
