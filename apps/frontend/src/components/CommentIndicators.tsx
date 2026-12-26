import { useEffect, useState } from "react";
import { loadExcalidraw } from "@/lib/excalidraw";
import type { ExcalidrawApi } from "@/lib/types";

type CommentIndicatorsProps = {
  readonly elementsWithComments: Map<string, number>;
  readonly excalidrawApiRef: React.MutableRefObject<ExcalidrawApi | null>;
  readonly onClickIndicator: (elementId: string) => void;
};

type IndicatorPos = { elementId: string; x: number; y: number; count: number };

export function CommentIndicators({
  elementsWithComments,
  excalidrawApiRef,
  onClickIndicator,
}: CommentIndicatorsProps) {
  const [indicators, setIndicators] = useState<IndicatorPos[]>([]);

  useEffect(() => {
    if (elementsWithComments.size === 0) {
      setIndicators([]);
      return;
    }

    let bounds: Awaited<ReturnType<typeof loadExcalidraw>>["getCommonBounds"] | undefined;

    function update() {
      const api = excalidrawApiRef.current;
      if (!api || !bounds) return;

      const { scrollX, scrollY, zoom } = api.getAppState();

      const positions: IndicatorPos[] = [];
      for (const el of api.getSceneElements()) {
        const count = elementsWithComments.get(el.id);
        if (!count) continue;
        // Not `x` and `width`: an arrow can go to the left of its `x`, and a shape can be turned.
        const [, top, right] = bounds([el]);
        const x = (right + scrollX) * zoom.value;
        const y = (top + scrollY) * zoom.value;
        positions.push({ elementId: el.id, x, y, count });
      }
      setIndicators(positions);
    }

    loadExcalidraw()
      .then(({ getCommonBounds }) => {
        bounds = getCommonBounds;
        update();
      })
      .catch(() => {});
    const interval = setInterval(update, 200);
    return () => clearInterval(interval);
  }, [elementsWithComments, excalidrawApiRef]);

  if (indicators.length === 0) return null;

  // `clip` and not `hidden`: focus on a marker out of view would scroll the layer, and move them all.
  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-clip">
      {indicators.map(({ elementId, x, y, count }) => (
        <button
          key={elementId}
          className="pointer-events-auto absolute flex h-5 w-5 items-center justify-center rounded-full bg-primary text-xs font-bold text-on-primary shadow-sm transition hover:scale-110 hover:bg-primary"
          style={{ left: x - 2, top: y - 2, transform: "translate(-50%, -50%)" }}
          onClick={() => onClickIndicator(elementId)}
          title={`${count} comment${count > 1 ? "s" : ""}`}
        >
          {count}
        </button>
      ))}
    </div>
  );
}
