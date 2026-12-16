import assert from "node:assert/strict";
import { test } from "node:test";
import {
  designVariables,
  gestureAxis,
  lightingFor,
  tiltFromPointer,
} from "../src/design.ts";
import { ConfigDraft } from "../src/editor-model.ts";
import { stateText, text } from "../src/localize.ts";
import { parseConfig } from "../src/model.ts";
import { compactProgress } from "../src/presentation.ts";
import { runPreset } from "../src/presets.ts";
import { progressLabels } from "../src/progress.ts";

const config = (row = {}, root = {}) => ({
  type: "custom:advanced-cover-blind-card",
  layout: "design",
  blinds: [{ entity: "cover.a", ...row }],
  ...root,
});

test("design style inherits per key; presets are local to rows; columns are root-only", () => {
  const result = parseConfig(
    config(
      {},
      {
        columns: 3,
        design: {
          height: 220,
          glass_color: "#bdf",
          animate: false,
          light_mode: "night",
        },
        blinds: [
          {
            name: "Pair",
            design: { height: 250, width: 400 },
            presets: [{ name: "Half", position: 50 }],
            entities: [
              {
                entity: "cover.a",
                design: { shutter_color: "#123456", animate: true },
                presets: [{ name: "Open", position: 100 }],
              },
              { entity: "cover.b" },
            ],
          },
        ],
      },
    ),
  );
  assert.equal(result.columns, 3);
  const group = result.rows[0];
  assert.deepEqual(group.presets, [{ name: "Half", position: 50 }]);
  assert.deepEqual(group.members[0].design, {
    height: 250,
    width: 400,
    glassColor: "#bdf",
    shutterColor: "#123456",
    lightMode: "night",
    animate: true,
  });
  assert.equal(group.members[1].presets, undefined);
  assert.equal(group.members[0].presets[0].position, 100);
  assert.ok(Object.isFrozen(group.members[0].design));
  assert.match(
    designVariables(group.members[0].design),
    /--shutter-color:#123456/,
  );
});

test("invalid design style, presets and column values are rejected", () => {
  for (const design of [
    null,
    [],
    { height: 119 },
    { width: 801 },
    { border_radius: -1 },
    { shutter_color: "red;display:none" },
    { light_mode: "moon" },
    { light_entity: "switch.a" },
    { light_max: 0 },
    { animate: "yes" },
    { tilt_gesture: 1 },
    { typo: true },
  ]) {
    assert.throws(() => parseConfig(config({ design })));
  }
  for (const presets of [
    null,
    {},
    [{ name: "", position: 10 }],
    [{ name: "A" }],
    [{ name: "A", tilt: 101 }],
    [{ name: "A", position: 2.5 }],
    [
      { name: "A", position: 50 },
      { name: "A", tilt: 25 },
    ],
  ]) {
    assert.throws(() => parseConfig(config({ presets })), /presets/);
  }
  for (const columns of [0, 5, 2.5, "3", null])
    assert.throws(() => parseConfig(config({}, { columns })), /columns/);
  assert.throws(() => parseConfig(config({ columns: 2 })), /columns/);
  assert.throws(() => parseConfig(config({}, { presets: [] })), /presets/);
});

test("editor preserves aliases and presets while changing grid and appearance", () => {
  const style = { height: 250 };
  const draft = new ConfigDraft();
  draft.setConfig(
    config(
      { design: style, presets: [{ name: "Evening", position: 15 }] },
      { design: style },
    ),
  );
  const withColumn = draft.update("columns", "3");
  assert.equal(withColumn.columns, 3);
  const withStyle = draft.updateDesign("height", "300");
  assert.equal(withStyle.design.height, 300);
  assert.equal(withStyle.blinds[0].design.height, 250);
  assert.equal(withStyle.blinds[0].presets[0].position, 15);
  assert.equal(draft.updateDesign("height", "999"), undefined);
  assert.ok(draft.error);
  assert.equal(draft.updateDesign("height", "220").design.height, 220);
});

test("direction lock preserves tap, vertical lift and horizontal tilt separation", () => {
  assert.equal(gestureAxis(2, 1, true), undefined);
  assert.equal(gestureAxis(2, 1, true, true), "position");
  assert.equal(gestureAxis(3, 10, true), "position");
  assert.equal(gestureAxis(15, 2, true), "tilt");
  assert.equal(gestureAxis(15, 2, false), "ignore");
  assert.equal(tiltFromPointer(75, 0, 100, 5), 75);
  assert.equal(tiltFromPointer(75, 0, 100, 5, true), 25);
  assert.equal(tiltFromPointer(120, 0, 100, 10), 100);
  assert.equal(tiltFromPointer(-5, 0, 100, 10), 0);
  assert.equal(tiltFromPointer(10, 0, 0, 10), null);
});

test("lighting follows the sun or actual lux; unsupported or missing reports stay neutral", () => {
  const hass = {
    connected: true,
    states: {
      "sun.sun": {
        entity_id: "sun.sun",
        state: "below_horizon",
        attributes: {},
      },
      "sensor.lux": {
        entity_id: "sensor.lux",
        state: "2000",
        attributes: { unit_of_measurement: "lx" },
      },
      "sensor.temperature": {
        entity_id: "sensor.temperature",
        state: "25",
        attributes: { unit_of_measurement: "°C" },
      },
    },
  };
  assert.deepEqual(lightingFor(undefined, hass), { mode: "night", level: 0 });
  assert.deepEqual(lightingFor({ lightMode: "day" }, hass), {
    mode: "day",
    level: 1,
  });
  assert.deepEqual(lightingFor({ lightMode: "off" }, hass), {
    mode: "off",
    level: 0,
  });
  assert.deepEqual(
    lightingFor({ lightEntity: "sensor.lux", lightMax: 4000 }, hass),
    { mode: "day", level: 0.5, lux: 2000 },
  );
  assert.equal(
    lightingFor({ lightEntity: "sensor.temperature" }, hass).mode,
    "unknown",
  );
  assert.equal(
    lightingFor(undefined, { ...hass, connected: false }).mode,
    "unknown",
  );
  hass.states["sensor.lux"].state = "unavailable";
  assert.equal(
    lightingFor({ lightEntity: "sensor.lux" }, hass).mode,
    "unknown",
  );
});

function presetFixture(overrides = {}) {
  const calls = [];
  let now = 0;
  let active = true;
  let ready = false;
  const ops = {
    active: () => active,
    allowed: () => true,
    send: async (axis, target) => {
      calls.push([axis, target]);
      return [{ status: "accepted" }];
    },
    positionReady: () => ready,
    waiting: () => {},
    pause: async () => {
      now += 1000;
      ready = true;
    },
    now: () => now,
    ...overrides,
  };
  return {
    calls,
    ops,
    cancel: () => {
      active = false;
    },
    advance: () => {
      now += 120000;
    },
  };
}

test("combined favorites wait for reported position and send exact targets", async () => {
  const f = presetFixture();
  const originalPause = f.ops.pause;
  f.ops.pause = async () => {
    assert.deepEqual(f.calls, [["position", 37]]);
    await originalPause();
  };
  assert.equal(
    await runPreset({ name: "Movie", position: 37, tilt: 22 }, f.ops),
    "success",
  );
  assert.deepEqual(f.calls, [
    ["position", 37],
    ["tilt", 22],
  ]);
});

test("combined favorites do not send tilt after cancellation, timeout, or partial failure", async () => {
  for (const outcome of ["cancelled", "timeout", "failed", "blocked"]) {
    const f = presetFixture();
    if (outcome === "cancelled") f.ops.pause = async () => f.cancel();
    if (outcome === "timeout") f.ops.pause = async () => f.advance();
    if (outcome === "failed")
      f.ops.send = async (axis, target) => {
        f.calls.push([axis, target]);
        return [{ status: "accepted" }, { status: "skipped" }];
      };
    if (outcome === "blocked") f.ops.allowed = (axis) => axis !== "tilt";
    assert.equal(
      await runPreset({ name: "Movie", position: 37, tilt: 22 }, f.ops),
      outcome,
    );
    assert.deepEqual(f.calls, outcome === "blocked" ? [] : [["position", 37]]);
  }
});

test("position-only and tilt-only favorites need no waiting; target zero is valid", async () => {
  for (const axis of ["position", "tilt"]) {
    const f = presetFixture({
      waiting: () => assert.fail("single axis should not wait"),
    });
    assert.equal(
      await runPreset({ name: "Zero", [axis]: 0 }, f.ops),
      "success",
    );
    assert.deepEqual(f.calls, [[axis, 0]]);
  }
});

test("French is selected for regional variants, including progress and validation", () => {
  for (const language of ["fr", "fr-FR", "FR_ca"]) {
    assert.equal(text("presets", language), "Favoris");
    assert.equal(stateText("closed", language), "fermé");
    assert.equal(progressLabels(language).target, "Cible");
    assert.equal(
      compactProgress({ code: "failed" }, language),
      "Échec de commande",
    );
    assert.match(
      text("designNumber", language, {
        path: "design.height",
        min: 120,
        max: 600,
      }),
      /120 et 600/,
    );
  }
});
