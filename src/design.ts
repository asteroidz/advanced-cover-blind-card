import { percentage, snapTarget, type TiltVisual } from "./model.ts";
import { lamellaWidth } from "./presentation.ts";

// HA reports opening: 100 at the headrail, 0 at the sill.
export function positionFromPointer(
  y: number,
  top: number,
  height: number,
  step: number,
): number | null {
  if (
    ![y, top, height, step].every(Number.isFinite) ||
    height <= 0 ||
    step <= 0
  )
    return null;
  return snapTarget(
    Math.min(100, Math.max(0, (1 - (y - top) / height) * 100)),
    step,
  );
}

export function positionFromKey(value: number, key: string, step: number) {
  if (key === "Home") return 0;
  if (key === "End") return 100;
  const up = ["ArrowUp", "ArrowRight", "PageUp"].includes(key);
  return Math.min(
    100,
    Math.max(
      0,
      up
        ? (Math.floor(value / step) + 1) * step
        : (Math.ceil(value / step) - 1) * step,
    ),
  );
}

// Shape geometry is illustrative. Null stays unknown; never invent a report.
export function curtainGeometry(
  position: number | null,
  tilt: number | null,
  visual: TiltVisual,
) {
  const pos = percentage(position);
  const width = lamellaWidth(percentage(tilt), visual);
  return {
    closed: pos === null ? null : 100 - pos,
    slatDepth: width === null ? null : (width / 8) * 16,
  };
}
