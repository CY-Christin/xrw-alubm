import { useCallback, useEffect, useRef, useState } from "react";

type AlbumType = "original" | "telegraph";

const FLUSH_DELAY = 1200; // ms of idle before a batch is sent

type Buffer = {
  type: AlbumType;
  id: number;
  photos: Map<number, number>; // photoId -> pending delta
  album: number; // album-button pending delta
};

/**
 * Client-side like batching. Double-taps/clicks bump an optimistic count
 * instantly and accumulate into a per-album buffer that is flushed after a
 * short idle, on tab hide, and on unmount. The buffer carries its own album,
 * so navigating to another album flushes the previous one rather than
 * misrouting its pending likes.
 */
export function useLikes({
  albumType,
  albumId,
  initialCount,
}: {
  albumType: AlbumType;
  albumId: number;
  initialCount: number;
}) {
  const [count, setCount] = useState(initialCount);
  const bufRef = useRef<Buffer | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentRef = useRef({ type: albumType, id: albumId });

  const doFlush = useCallback((buf: Buffer | null, useBeacon: boolean) => {
    if (!buf) return;
    const likes = Array.from(buf.photos.entries()).map(([photoId, delta]) => ({
      photoId,
      delta,
    }));
    if (likes.length === 0 && buf.album === 0) return;
    buf.photos = new Map();
    const albumDelta = buf.album;
    buf.album = 0;

    const body = JSON.stringify({
      albumType: buf.type,
      albumId: buf.id,
      likes,
      albumDelta,
    });

    if (useBeacon && typeof navigator !== "undefined" && navigator.sendBeacon) {
      navigator.sendBeacon("/api/like", new Blob([body], { type: "application/json" }));
      return;
    }

    fetch("/api/like", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    })
      .then((r) => r.json() as Promise<{ ok?: boolean; count?: number }>)
      .then((d) => {
        // Only reconcile if we're still viewing the album this batch belonged to.
        if (
          d.ok &&
          typeof d.count === "number" &&
          currentRef.current.type === buf.type &&
          currentRef.current.id === buf.id
        ) {
          setCount((c) => Math.max(c, d.count as number));
        }
      })
      .catch(() => {
        /* keep the optimistic count */
      });
  }, []);

  const ensureBuf = useCallback((): Buffer => {
    const b = bufRef.current;
    if (b && b.type === albumType && b.id === albumId) return b;
    if (b) doFlush(b, false); // switched album → flush the old buffer
    const fresh: Buffer = { type: albumType, id: albumId, photos: new Map(), album: 0 };
    bufRef.current = fresh;
    return fresh;
  }, [albumType, albumId, doFlush]);

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => doFlush(bufRef.current, false), FLUSH_DELAY);
  }, [doFlush]);

  const likePhoto = useCallback(
    (photoId: number) => {
      const b = ensureBuf();
      b.photos.set(photoId, (b.photos.get(photoId) ?? 0) + 1);
      setCount((c) => c + 1);
      schedule();
    },
    [ensureBuf, schedule]
  );

  const likeAlbum = useCallback(() => {
    const b = ensureBuf();
    b.album += 1;
    setCount((c) => c + 1);
    schedule();
  }, [ensureBuf, schedule]);

  // Adopt the new album's count when navigating between albums in place.
  useEffect(() => {
    currentRef.current = { type: albumType, id: albumId };
    setCount(initialCount);
  }, [albumType, albumId, initialCount]);

  // Flush on tab hide and on unmount.
  useEffect(() => {
    const onHide = () => doFlush(bufRef.current, true);
    const onVis = () => {
      if (document.visibilityState === "hidden") doFlush(bufRef.current, true);
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVis);
      doFlush(bufRef.current, true);
    };
  }, [doFlush]);

  return { count, likePhoto, likeAlbum };
}
