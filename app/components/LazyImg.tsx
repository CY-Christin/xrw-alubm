import { useEffect, useRef, useState } from "react";

interface Props {
  src: string;
  alt: string;
  className?: string;
  eager?: boolean;
  /** Show immediately with no fade (e.g. when returning to a cached list). */
  instant?: boolean;
  style?: React.CSSProperties;
  onClick?: () => void;
}

export default function LazyImg({ src, alt, className = "", eager = false, instant = false, style, onClick }: Props) {
  const ref = useRef<HTMLImageElement>(null);
  const [visible, setVisible] = useState(eager || instant);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (eager || visible) return;
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            setVisible(true);
            io.disconnect();
          }
        });
      },
      { rootMargin: "300px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible, eager]);

  // A cached image (e.g. the same covers on reload) can finish loading before
  // React attaches onLoad, so the event never fires and the fade-in never runs,
  // leaving the image at opacity:0 despite a successful request. Detect that the
  // image is already complete and mark it loaded directly.
  useEffect(() => {
    if (!visible) return;
    const el = ref.current;
    if (el && el.complete && el.naturalWidth > 0) setLoaded(true);
  }, [visible, src]);

  return (
    <img
      ref={ref}
      src={visible ? src : undefined}
      alt={alt}
      className={`${className} ${loaded || instant ? "loaded" : ""}`}
      // Forcing opacity from the first render skips the fade transition (it only
      // animates on change), so a returned-to cached cover shows instantly.
      style={instant ? { ...style, opacity: 1 } : style}
      onLoad={() => setLoaded(true)}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onClick={onClick}
    />
  );
}
