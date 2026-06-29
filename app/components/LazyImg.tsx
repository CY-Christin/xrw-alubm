import { useEffect, useRef, useState } from "react";

interface Props {
  src: string;
  alt: string;
  className?: string;
  eager?: boolean;
  style?: React.CSSProperties;
  onClick?: () => void;
}

export default function LazyImg({ src, alt, className = "", eager = false, style, onClick }: Props) {
  const ref = useRef<HTMLImageElement>(null);
  const [visible, setVisible] = useState(eager);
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

  return (
    <img
      ref={ref}
      src={visible ? src : undefined}
      alt={alt}
      className={`${className} ${loaded ? "loaded" : ""}`}
      style={style}
      onLoad={() => setLoaded(true)}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onClick={onClick}
    />
  );
}
