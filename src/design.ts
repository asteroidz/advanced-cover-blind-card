import {
  type DesignStyle,
  type HomeAssistant,
  percentage,
  snapTarget,
  type TiltVisual,
} from "./model.ts";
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

export function gestureAxis(
  dx: number,
  dy: number,
  tilt: boolean,
  final = false,
): "position" | "tilt" | "ignore" | undefined {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 8)
    return final ? "position" : undefined;
  return Math.abs(dx) > Math.abs(dy) ? (tilt ? "tilt" : "ignore") : "position";
}

export function tiltFromPointer(
  x: number,
  left: number,
  width: number,
  step: number,
  rtl = false,
) {
  if (![x, left, width, step].every(Number.isFinite) || width <= 0 || step <= 0)
    return null;
  const fraction = Math.min(1, Math.max(0, (x - left) / width));
  return snapTarget((rtl ? 1 - fraction : fraction) * 100, step);
}

export function lightingFor(
  style: DesignStyle | undefined,
  hass: HomeAssistant | undefined,
): { mode: "day" | "night" | "unknown" | "off"; level: number; lux?: number } {
  const mode = style?.lightMode ?? "auto";
  if (mode === "off") return { mode, level: 0 };
  if (mode === "day" || mode === "night")
    return { mode, level: mode === "day" ? 1 : 0 };
  const entity = hass?.connected
    ? hass.states[style?.lightEntity ?? "sun.sun"]
    : undefined;
  if (entity?.state === "above_horizon") return { mode: "day", level: 1 };
  if (entity?.state === "below_horizon") return { mode: "night", level: 0 };
  if (
    entity?.entity_id.startsWith("sensor.") &&
    entity.state.trim() &&
    entity.attributes.unit_of_measurement === "lx"
  ) {
    const lux = Number(entity.state);
    if (Number.isFinite(lux) && lux >= 0)
      return {
        mode: lux < 10 ? "night" : "day",
        level: Math.min(1, lux / (style?.lightMax ?? 10000)),
        lux,
      };
  }
  return { mode: "unknown", level: 0 };
}

export function designVariables(style: DesignStyle | undefined): string {
  if (!style) return "";
  return [
    style.height !== undefined ? `--design-height:${style.height}px` : "",
    style.width !== undefined ? `--design-width:${style.width}px` : "",
    style.borderRadius !== undefined
      ? `--design-radius:${style.borderRadius}px`
      : "",
    style.shutterColor ? `--shutter-color:${style.shutterColor}` : "",
    style.frameColor ? `--frame-color:${style.frameColor}` : "",
    style.glassColor ? `--glass-color:${style.glassColor}` : "",
  ]
    .filter(Boolean)
    .join(";");
}
