import type { Axis, Preset } from "./model.ts";

export type PresetResult =
  | "success"
  | "cancelled"
  | "failed"
  | "timeout"
  | "blocked";

export async function runPreset(
  preset: Preset,
  ops: {
    active(): boolean;
    allowed(axis: Axis): boolean;
    send(axis: Axis, target: number): Promise<readonly { status: string }[]>;
    positionReady(target: number): boolean;
    waiting(): void;
    pause(): Promise<void>;
    now(): number;
  },
): Promise<PresetResult> {
  const axes: Axis[] = [];
  if (preset.position !== undefined) axes.push("position");
  if (preset.tilt !== undefined) axes.push("tilt");
  if (!ops.active()) return "cancelled";
  if (!axes.length || axes.some((axis) => !ops.allowed(axis))) return "blocked";
  for (const axis of axes) {
    if (!ops.active()) return "cancelled";
    if (!ops.allowed(axis)) return "blocked";
    const target = preset[axis];
    if (target === undefined) return "blocked";
    try {
      const results = await ops.send(axis, target);
      if (!ops.active()) return "cancelled";
      if (
        !results.length ||
        results.some((result) => result.status !== "accepted")
      )
        return "failed";
    } catch {
      return "failed";
    }
    if (axis === "position" && preset.tilt !== undefined) {
      ops.waiting();
      const deadline = ops.now() + 120000;
      while (!ops.positionReady(target)) {
        if (!ops.active()) return "cancelled";
        if (ops.now() >= deadline) return "timeout";
        await ops.pause();
      }
    }
  }
  return "success";
}
