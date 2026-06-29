import { useEffect, useMemo, useRef, useState } from "react";
import LazyImg from "~/components/LazyImg";
import type { PhotoWithDimensions } from "~/hooks/usePhotoDimensions";

interface Props {
  photos: PhotoWithDimensions[];
  onOpen: (idx: number) => void;
}

interface RowItem extends PhotoWithDimensions {
  displayWidth: number;
  displayHeight: number;
}

interface Row {
  items: RowItem[];
  height: number;
}

function buildRows(photos: PhotoWithDimensions[], containerWidth: number, targetHeight: number, gap = 8): Row[] {
  if (containerWidth < 100) return [];
  const rows: Row[] = [];
  let current: PhotoWithDimensions[] = [];
  let summedAspect = 0;

  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    const aspect = p.width / p.height;
    current.push(p);
    summedAspect += aspect;
    const totalGaps = (current.length - 1) * gap;
    const naturalWidth = summedAspect * targetHeight + totalGaps;

    if (naturalWidth >= containerWidth) {
      const availWidth = containerWidth - totalGaps;
      const rowHeight = availWidth / summedAspect;
      rows.push({
        items: current.map((c) => ({
          ...c,
          displayWidth: (c.width / c.height) * rowHeight,
          displayHeight: rowHeight,
        })),
        height: rowHeight,
      });
      current = [];
      summedAspect = 0;
    }
  }

  if (current.length) {
    rows.push({
      items: current.map((c) => ({
        ...c,
        displayWidth: (c.width / c.height) * targetHeight,
        displayHeight: targetHeight,
      })),
      height: targetHeight,
    });
  }

  return rows;
}

export default function JustifiedRows({ photos, onOpen }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [rowH, setRowH] = useState(280);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const w = el.offsetWidth;
      setWidth(w);
      if (w < 600) setRowH(160);
      else if (w < 1000) setRowH(220);
      else setRowH(280);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rows = useMemo(() => buildRows(photos, width, rowH, 8), [photos, width, rowH]);

  let flatIdx = 0;
  return (
    <div className="justified-rows" ref={ref}>
      {rows.map((row, ri) =>
        row.items.map((item, ii) => {
          const idx = flatIdx++;
          return (
            <div
              key={`${item.id}-${ri}-${ii}`}
              className="jr-item"
              style={{ width: item.displayWidth, height: item.displayHeight }}
              onClick={() => onOpen(idx)}
            >
              <LazyImg src={item.url} alt="" eager={idx < 8} />
            </div>
          );
        })
      )}
    </div>
  );
}
