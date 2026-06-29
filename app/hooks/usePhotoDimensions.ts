import { useEffect, useMemo, useState } from "react";

interface Photo {
  id: number;
  album_id: number;
  url: string;
}

export interface PhotoWithDimensions extends Photo {
  width: number;
  height: number;
}

const FALLBACK = { width: 3, height: 4 };

const loadSize = (src: string) =>
  new Promise<{ width: number; height: number }>((resolve) => {
    const img = new Image();
    img.referrerPolicy = "no-referrer";
    img.onload = () =>
      resolve({
        width: img.naturalWidth || FALLBACK.width,
        height: img.naturalHeight || FALLBACK.height,
      });
    img.onerror = () => resolve(FALLBACK);
    img.src = src;
  });

export function usePhotoDimensions(photos: Photo[]) {
  const [sizes, setSizes] = useState<Record<string, { width: number; height: number }>>({});

  useEffect(() => {
    if (photos.length === 0) return;
    const missing = photos.filter((p) => !sizes[p.url]);
    if (missing.length === 0) return;

    let cancelled = false;
    const BATCH = 12;

    for (let i = 0; i < missing.length; i += BATCH) {
      const batch = missing.slice(i, i + BATCH);
      Promise.all(batch.map(async (p) => ({ url: p.url, ...(await loadSize(p.url)) }))).then(
        (results) => {
          if (cancelled) return;
          setSizes((prev) => {
            const next = { ...prev };
            let changed = false;
            results.forEach((r) => {
              if (!next[r.url]) {
                next[r.url] = { width: r.width, height: r.height };
                changed = true;
              }
            });
            return changed ? next : prev;
          });
        }
      );
    }

    return () => {
      cancelled = true;
    };
  }, [photos, sizes]);

  const photosWithDimensions = useMemo<PhotoWithDimensions[]>(
    () =>
      photos.map((p) => ({
        ...p,
        width: sizes[p.url]?.width ?? FALLBACK.width,
        height: sizes[p.url]?.height ?? FALLBACK.height,
      })),
    [photos, sizes]
  );

  const isLoading = useMemo(() => photos.some((p) => !sizes[p.url]), [photos, sizes]);

  return { photosWithDimensions, isLoading };
}
