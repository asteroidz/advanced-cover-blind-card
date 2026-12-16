import assert from "node:assert/strict";
import { test } from "node:test";
import { CoverController } from "../src/controller.ts";
import { ConfigDraft } from "../src/editor-model.ts";
import { GroupController } from "../src/group.ts";
import { parseConfig } from "../src/model.ts";

const config = (root = {}, row = {}, member = {}) => ({
  type: "custom:advanced-cover-blind-card",
  ...root,
  blinds: [
    {
      ...row,
      entities: [{ entity: "cover.a", ...member }, { entity: "cover.b" }],
    },
  ],
});

function fixture(input, features = [255, 255]) {
  const calls = [];
  const row = parseConfig(input).rows[0];
  const hass = {
    connected: true,
    states: Object.fromEntries(
      row.members.map(({ entity }, index) => [
        entity,
        {
          entity_id: entity,
          state: "open",
          attributes: {
            supported_features: features[index],
            current_position: 30 + index * 20,
            ...(features[index] & 128 ? { current_tilt_position: 40 } : {}),
          },
        },
      ]),
    ),
    services: {
      cover: Object.fromEntries(
        [
          "open_cover",
          "close_cover",
          "stop_cover",
          "set_cover_position",
          "set_cover_tilt_position",
          "stop_cover_tilt",
        ].map((name) => [name, {}]),
      ),
    },
    callService: async (_domain, service, data, target) => {
      calls.push({ service, data, target });
    },
  };
  const members = row.members.map((memberConfig) => {
    const member = new CoverController();
    member.configureCover(memberConfig);
    member.setHass(hass);
    member.setAttached(true);
    return member;
  });
  const group = new GroupController(members, () => {}, row.showTilt);
  return { calls, group, members };
}

test("show_tilt defaults to true, inherits and permits explicit overrides", () => {
  const defaults = parseConfig(config());
  assert.equal(defaults.showTilt, true);
  assert.equal(defaults.rows[0].showTilt, true);
  assert.ok(defaults.rows[0].members.every((member) => member.showTilt));
  const inherited = parseConfig(
    config({ show_tilt: false }, {}, { show_tilt: true }),
  );
  assert.equal(inherited.rows[0].showTilt, false);
  assert.deepEqual(
    inherited.rows[0].members.map((member) => member.showTilt),
    [true, false],
  );
  const override = parseConfig(
    config({ show_tilt: false }, { show_tilt: true }),
  );
  assert.ok(override.rows[0].members.every((member) => member.showTilt));
  for (const bad of [null, 0, "false", [], {}]) {
    for (const value of [
      config({ show_tilt: bad }),
      config({}, { show_tilt: bad }),
      config({}, {}, { show_tilt: bad }),
    ])
      assert.throws(() => parseConfig(value), /show_tilt must be a boolean/);
  }
  assert.equal(
    parseConfig({
      type: "custom:advanced-cover-blind-card",
      blinds: [{ entity: "cover.a", show_tilt: false }],
    }).rows[0].showTilt,
    false,
  );
});

test("roller shutter groups retain position, open/close and independent lift-stop without tilt calls", async () => {
  const { group, members, calls } = fixture(
    config({ show_tilt: false }),
    [15, 15],
  );
  assert.equal(group.tiltEnabled, false);
  assert.equal(group.reasonKey("tilt"), "tiltDisabled");
  assert.equal(members[0].reasonKey("tilt"), "tiltDisabled");
  await group.perform("tilt", 20);
  await members[0].perform("tilt", 20);
  assert.deepEqual(calls, []);
  assert.equal(group.aggregate("position").text, "30–50%");
  await group.perform("position", 70);
  await group.perform("open");
  await group.perform("close");
  await group.stop();
  assert.deepEqual(
    calls.map((x) => x.service),
    [
      "set_cover_position",
      "set_cover_position",
      "open_cover",
      "open_cover",
      "close_cover",
      "close_cover",
      "stop_cover",
      "stop_cover",
    ],
  );
  assert.ok(calls.slice(0, 2).every((x) => x.data.position === 70));
});

test("mixed group hides aggregate tilt while enabled member keeps tilt and STOP is safe", async () => {
  const { group, members, calls } = fixture(
    config({}, {}, { show_tilt: false }),
    [15, 255],
  );
  assert.equal(group.tiltEnabled, false);
  assert.equal(group.reasonKey("tilt"), "tiltDisabled");
  await group.perform("tilt", 30);
  assert.deepEqual(calls, []);
  await members[1].perform("tilt", 60);
  assert.deepEqual(calls, [
    {
      service: "set_cover_tilt_position",
      data: { tilt_position: 60 },
      target: { entity_id: "cover.b" },
    },
  ]);
  await group.stop();
  assert.deepEqual(
    calls
      .slice(1)
      .map((x) => [x.service, x.target.entity_id])
      .sort(),
    [
      ["stop_cover", "cover.a"],
      ["stop_cover", "cover.b"],
      ["stop_cover_tilt", "cover.b"],
    ],
  );
});

test("an explicitly hidden group still permits independently enabled member tilt", async () => {
  const { group, members, calls } = fixture(
    config({}, { show_tilt: false }, { show_tilt: true }),
  );
  assert.equal(group.tiltEnabled, false);
  await group.perform("tilt", 50);
  await members[0].perform("tilt", 60);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].target.entity_id, "cover.a");
});

test("legacy group keeps tilt, and hidden tilt does not suppress genuine supported STOP", async () => {
  const legacy = fixture(config());
  assert.equal(legacy.group.tiltEnabled, true);
  await legacy.group.perform("tilt", 75);
  assert.equal(legacy.calls.length, 2);
  assert.ok(
    legacy.calls.every((call) => call.service === "set_cover_tilt_position"),
  );
  const hidden = fixture(config({ show_tilt: false }));
  await hidden.group.stop();
  assert.deepEqual(hidden.calls.map((call) => call.service).sort(), [
    "stop_cover",
    "stop_cover",
    "stop_cover_tilt",
    "stop_cover_tilt",
  ]);
});

test("editor changes only global show_tilt and preserves member YAML", () => {
  const original = config({}, {}, { show_tilt: true });
  const draft = new ConfigDraft();
  draft.setConfig(original);
  const updated = draft.update("show_tilt", "false");
  assert.equal(updated.show_tilt, false);
  assert.deepEqual(updated.blinds, original.blinds);
  assert.equal(draft.value("show_tilt"), "false");
  const reset = draft.update("show_tilt", "");
  assert.equal(Object.hasOwn(reset, "show_tilt"), false);
  assert.deepEqual(reset.blinds, original.blinds);
});
