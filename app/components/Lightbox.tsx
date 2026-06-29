import { useEffect, useRef, useState } from "react";

interface Props {
  photos: { url: string }[];
  idx: number | null;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSelect: (i: number) => void;
}

function LbImage({ src }: { src: string }) {
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setLoaded(false);
  }, [src]);

  return (
    <img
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

export default function Lightbox({ photos, idx, onClose, onPrev, onNext, onSelect }: Props) {
  const isOpen = idx !== null;
  const total = photos.length;
  const thumbsRef = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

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

  // Touch swipe on the stage → prev / next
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
    // horizontal intent only, with a minimum travel
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0) onNext();
      else onPrev();
    }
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

      <div className="lb-stage" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {isOpen && idx !== null && <LbImage src={photos[idx].url} />}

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
