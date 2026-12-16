import assert from "node:assert/strict";
import { test } from "node:test";
import { CoverController } from "../src/controller.ts";
import {
  curtainGeometry,
  positionFromKey,
  positionFromPointer,
} from "../src/design.ts";
import { ConfigDraft } from "../src/editor-model.ts";
import { GroupController } from "../src/group.ts";
import {
  defaultTiltVisual,
  designModeFor,
  parseConfig,
  tiltControlEnabled,
} from "../src/model.ts";

const yaml = (row = {}, root = {}) => ({
  type: "custom:advanced-cover-blind-card",
  layout: "design",
  ...root,
  blinds: [{ entity: "cover.a", ...row }],
});
const grouped = (members, row = {}, root = {}) => ({
  ...yaml({}, root),
  blinds: [{ name: "Pair", entities: members, ...row }],
});
test("design layout is inherited, but design_mode belongs exclusively to entities", () => {
  const config = parseConfig(
    grouped([
      { entity: "cover.a", design_mode: "blind" },
      { entity: "cover.b" },
      { entity: "cover.c", layout: "inline", design_mode: "cover" },
    ]),
  );
  assert.equal(config.layout, "design");
  assert.equal(config.rows[0].layout, "design");
  assert.ok(!Object.hasOwn(config, "designMode"));
  assert.ok(!Object.hasOwn(config.rows[0], "designMode"));
  const [a, b, c] = config.rows[0].members;
  assert.equal(a.layout, "design");
  assert.equal(designModeFor(a), "blind");
  assert.equal(designModeFor(b), "cover");
  assert.equal(c.layout, "inline");
  assert.equal(tiltControlEnabled(a), true);
  assert.equal(tiltControlEnabled(b), false);
  assert.equal(tiltControlEnabled(c), true);
  assert.equal(
    tiltControlEnabled(
      parseConfig(yaml({ design_mode: "blind", show_tilt: false })).rows[0],
    ),
    false,
  );
  for (const bad of [null, 0, true, "shutter", "BLIND", {}, []]) {
    assert.throws(() => parseConfig(yaml({ design_mode: bad })), /design_mode/);
  }
  assert.throws(
    () => parseConfig(yaml({}, { design_mode: "cover" })),
    /design_mode/,
  );
  assert.throws(
    () =>
      parseConfig(
        grouped([{ entity: "cover.a" }, { entity: "cover.b" }], {
          design_mode: "blind",
        }),
      ),
    /design_mode/,
  );
});

test("vertical positions are 100 at top and zero at bottom, clamped and snapped", () => {
  for (const step of [1, 2, 4, 5, 10, 20, 25, 50, 100]) {
    assert.equal(positionFromPointer(10, 10, 200, step), 100);
    assert.equal(positionFromPointer(210, 10, 200, step), 0);
    assert.equal(positionFromPointer(300, 10, 200, step), 0);
    assert.equal(positionFromPointer(-20, 10, 200, step), 100);
  }
  assert.equal(positionFromPointer(148, 10, 200, 10), 30);
  assert.equal(positionFromPointer(143, 10, 200, 1), 34);
  assert.equal(positionFromPointer(10, 10, 0, 10), null);
  assert.equal(positionFromPointer(NaN, 10, 200, 10), null);
  assert.equal(positionFromKey(34, "ArrowUp", 10), 40);
  assert.equal(positionFromKey(34, "ArrowDown", 10), 30);
  assert.equal(positionFromKey(40, "ArrowUp", 10), 50);
  assert.equal(positionFromKey(40, "ArrowDown", 10), 30);
  assert.equal(positionFromKey(0, "ArrowDown", 10), 0);
  assert.equal(positionFromKey(100, "ArrowUp", 10), 100);
  assert.equal(positionFromKey(50, "Home", 10), 0);
  assert.equal(positionFromKey(50, "End", 10), 100);
});

test("graphical position and louver depth reflect known values only", () => {
  const visual = defaultTiltVisual;
  assert.equal(curtainGeometry(100, 50, visual).closed, 0);
  assert.equal(curtainGeometry(75, 50, visual).closed, 25);
  assert.equal(curtainGeometry(0, 50, visual).closed, 100);
  assert.equal(curtainGeometry(null, null, visual).closed, null);
  assert.equal(curtainGeometry(null, null, visual).slatDepth, null);
  assert.ok(
    curtainGeometry(50, 0, visual).slatDepth >
      curtainGeometry(50, 100, visual).slatDepth,
  );
  assert.equal(
    curtainGeometry(50, 100, { ...visual, invert: true }).slatDepth,
    curtainGeometry(50, 0, visual).slatDepth,
  );
});

function fixture(modes) {
  const row = parseConfig(
    grouped(
      modes.map((design_mode, i) => ({ entity: `cover.x${i}`, design_mode })),
    ),
  ).rows[0];
  const calls = [];
  const hass = {
    connected: true,
    states: Object.fromEntries(
      row.members.map((member, i) => [
        member.entity,
        {
          entity_id: member.entity,
          state: "open",
          attributes: {
            current_position: 30 + i * 20,
            current_tilt_position: 50,
            supported_features: 255,
          },
        },
      ]),
    ),
    services: {
      cover: Object.fromEntries(
        [
          "set_cover_position",
          "set_cover_tilt_position",
          "open_cover",
          "close_cover",
          "stop_cover",
          "stop_cover_tilt",
        ].map((s) => [s, {}]),
      ),
    },
    callService: async (_domain, service, data, target) =>
      calls.push({ service, data, target }),
  };
  const members = row.members.map((config) => {
    const member = new CoverController();
    member.configureCover(config);
    member.setHass(hass);
    member.setAttached(true);
    return member;
  });
  return {
    calls,
    members,
    group: new GroupController(members, () => {}, row.showTilt),
  };
}
test("a mixed design group dispatches position on release, never shared tilt; blind keeps its own tilt", async () => {
  const { calls, members, group } = fixture(["cover", "blind"]);
  assert.equal(group.tiltEnabled, false);
  assert.equal(members[0].reasonKey("tilt"), "tiltDisabled");
  assert.equal(members[1].reasonKey("tilt"), null);
  assert.equal(group.begin("position", "pointer"), true);
  group.input("position", 70);
  assert.deepEqual(calls, []);
  await group.finish("position", "pointer");
  assert.equal(calls.length, 2);
  assert.ok(
    calls.every(
      (c) => c.service === "set_cover_position" && c.data.position === 70,
    ),
  );
  await group.perform("tilt", 25);
  assert.equal(calls.length, 2);
  await members[1].perform("tilt", 25);
  assert.equal(calls.at(-1).service, "set_cover_tilt_position");
  assert.equal(calls.at(-1).target.entity_id, "cover.x1");
  await group.stop();
  assert.ok(
    calls.some(
      (c) => c.service === "stop_cover" && c.target.entity_id === "cover.x0",
    ),
  );
  assert.ok(
    calls.some(
      (c) =>
        c.service === "stop_cover_tilt" && c.target.entity_id === "cover.x0",
    ),
  );
  for (const member of members) member.setAttached(false);
  group.dispose();
});
test("all-blind design group can tilt; cancelling graphical previews never sends commands", async () => {
  const { group, calls, members } = fixture(["blind", "blind"]);
  assert.equal(group.tiltEnabled, true);
  group.begin("position", "pointer");
  group.input("position", 80);
  group.cancel();
  await group.finish("position", "pointer");
  assert.deepEqual(calls, []);
  await group.perform("tilt", 40);
  assert.equal(calls.length, 2);
  assert.ok(
    calls.every(
      (c) =>
        c.service === "set_cover_tilt_position" && c.data.tilt_position === 40,
    ),
  );
  for (const member of members) member.setAttached(false);
  group.dispose();
});

test("visual editor writes design_mode to the individual entity only and preserves other fields", () => {
  const raw = grouped([
    { entity: "cover.a", name: "A" },
    { entity: "cover.b", design_mode: "blind", show_values: false },
  ]);
  const draft = new ConfigDraft();
  draft.setConfig(raw);
  assert.deepEqual(
    draft.designEntities().map(({ entity, value }) => [entity, value]),
    [
      ["cover.a", ""],
      ["cover.b", "blind"],
    ],
  );
  const changed = draft.updateDesignMode("cover.a", "cover");
  assert.equal(changed.blinds[0].entities[0].design_mode, "cover");
  assert.deepEqual(changed.blinds[0].entities[1], raw.blinds[0].entities[1]);
  assert.ok(!Object.hasOwn(changed, "design_mode"));
  assert.ok(!Object.hasOwn(changed.blinds[0], "design_mode"));
  assert.equal(raw.blinds[0].entities[0].design_mode, undefined);
  assert.equal(
    draft.updateDesignMode("cover.a", "").blinds[0].entities[0].design_mode,
    undefined,
  );
});
