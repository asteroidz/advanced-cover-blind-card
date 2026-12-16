import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// A real Chromium browser runs against a loopback-only, simulated HA fixture.
// CHROME_PATH must point to a local Chrome/Chromium/Edge executable when no
// standard installation is found. No browser sandbox flags are disabled.
const standardLocations = [
  process.platform === "win32" &&
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  process.platform === "win32" &&
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  process.platform === "win32" &&
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
  process.platform === "darwin" &&
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  process.platform === "darwin" &&
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  process.platform === "linux" && "/usr/bin/chromium",
  process.platform === "linux" && "/usr/bin/google-chrome",
  process.platform === "linux" && "/usr/bin/microsoft-edge",
].filter(Boolean);
const candidates = process.env.CHROME_PATH
  ? [process.env.CHROME_PATH]
  : standardLocations;
let executable;
for (const path of candidates) {
  try {
    await access(path);
    executable = path;
    break;
  } catch {
    /* Try the next standard location. */
  }
}
if (!executable)
  throw new Error(
    "Chrome/Chromium/Edge not found. Set CHROME_PATH to the browser executable.",
  );

const root = new URL("../", import.meta.url);
const bundle = await readFile(
  new URL("../dist/advanced-cover-blind-card.js", import.meta.url),
  "utf8",
);
const metadata = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);
assert.ok(
  bundle.startsWith(`/*!\nAdvanced Cover & Blind Card v${metadata.version}\n`),
  "Bundle version is stale; run pnpm build before pnpm test:browser.",
);
const fresh = await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: ["src/index.ts"],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  legalComments: "inline",
  write: false,
  logLevel: "silent",
});
assert.ok(
  bundle.endsWith(fresh.outputFiles[0].text),
  "Bundle is stale; run pnpm build before pnpm test:browser.",
);
const fixture = await readFile(
  new URL("browser-fixture.html", import.meta.url),
);
const server = createServer((request, response) => {
  if (request.url === "/") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(fixture);
  } else if (request.url === "/card.js") {
    response.writeHead(200, {
      "content-type": "text/javascript; charset=utf-8",
    });
    response.end(bundle);
  } else {
    response.writeHead(404);
    response.end();
  }
});
await new Promise((resolve, reject) =>
  server.once("error", reject).listen(0, "127.0.0.1", resolve),
);
const address = `http://127.0.0.1:${server.address().port}`;
const profile = await mkdtemp(join(tmpdir(), "blind-card-browser-"));
const resolvedTemp = await realpath(tmpdir());
const resolvedProfile = await realpath(profile);
const profileWithinTemp = relative(resolvedTemp, resolvedProfile);
assert.ok(
  profileWithinTemp &&
    !isAbsolute(profileWithinTemp) &&
    profileWithinTemp !== ".." &&
    !profileWithinTemp.startsWith(`..${sep}`),
  "Temporary browser profile resolved outside the temporary directory.",
);
let child, socket;
try {
  child = spawn(
    executable,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--remote-debugging-address=127.0.0.1",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] },
  );
  let stderr = "",
    launchError;
  child.stderr.on("data", (chunk) => {
    stderr = (stderr + chunk).slice(-4000);
  });
  child.on("error", (error) => {
    launchError = error;
  });
  let portFile;
  for (let i = 0; i < 120; i++) {
    if (launchError) throw launchError;
    if (child.exitCode !== null)
      throw new Error(`Browser exited before starting: ${stderr}`);
    try {
      portFile = await readFile(join(profile, "DevToolsActivePort"), "utf8");
      break;
    } catch {
      await delay(100);
    }
  }
  if (!portFile)
    throw new Error(`Browser debugging endpoint did not start: ${stderr}`);
  const [port, path] = portFile.trim().split(/\r?\n/);
  assert.match(port, /^\d+$/);
  assert.match(path, /^\/devtools\/browser\//);
  socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let serial = 0;
  const pending = new Map();
  socket.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (!msg.id) return;
    const entry = pending.get(msg.id);
    if (!entry) return;
    pending.delete(msg.id);
    clearTimeout(entry.timeout);
    if (msg.error) entry.reject(new Error(msg.error.message));
    else entry.resolve(msg.result);
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++serial;
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Browser command timed out: ${method}`));
      }, 10000);
      pending.set(id, { resolve, reject, timeout });
      socket.send(
        JSON.stringify({
          id,
          method,
          params,
          ...(sessionId ? { sessionId } : {}),
        }),
      );
    });
  const target = await send("Target.createTarget", { url: "about:blank" });
  const session = (
    await send("Target.attachToTarget", {
      targetId: target.targetId,
      flatten: true,
    })
  ).sessionId;
  const command = (method, params = {}) => send(method, params, session);
  await command("Page.enable");
  await command("Runtime.enable");
  await command("Emulation.setDeviceMetricsOverride", {
    width: 360,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await command("Page.navigate", { url: address });
  const evaluate = async (expression) => {
    const r = await command("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails)
      throw new Error(
        r.exceptionDetails.exception?.description ?? r.exceptionDetails.text,
      );
    return r.result.value;
  };
  for (let i = 0; i < 100; i++) {
    if (await evaluate("!!window.ready")) break;
    if (i === 99) throw new Error("Fixture did not load.");
    await delay(100);
  }
  const run = (fn) => evaluate(`(${fn.toString()})()`);
  const settle = () =>
    run(async () => {
      await card.updateComplete;
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
    });
  const calls = () => evaluate("window.calls");
  assert.deepEqual(await calls(), []);
  await run(() => card.shadowRoot.querySelector(".expand").click());
  await settle();
  assert.equal(
    await run(() => card.shadowRoot.querySelectorAll("[data-row]").length),
    3,
  );
  assert.deepEqual(await calls(), []);
  console.log("PASS passive initialization and group expansion");
  const mixed = await run(() => {
    const row = card.shadowRoot.querySelector('[data-row="row-0"]');
    const input = row.querySelector("#row-0-position");
    return {
      summary: [
        ...row.querySelectorAll(":scope > .inline-grid .inline-readings"),
      ]
        .map((n) => n.textContent)
        .join(" "),
      accessible: input.getAttribute("aria-valuetext"),
    };
  });
  assert.match(mixed.summary, /20–60%/);
  assert.match(mixed.accessible, /20–60%/);
  console.log(
    "PASS mixed group range remains visible with show_values disabled",
  );
  const geometry = await run(() => {
    const root = card.shadowRoot,
      box = card.getBoundingClientRect();
    return [...root.querySelectorAll(".inline-arrow,.stop,.expand")]
      .filter((n) => n.getClientRects().length)
      .map((n) => {
        const r = n.getBoundingClientRect();
        return {
          left: r.left,
          right: r.right,
          width: r.width,
          height: r.height,
          boxLeft: box.left,
          boxRight: box.right,
        };
      });
  });
  assert.ok(geometry.length >= 8);
  for (const b of geometry)
    assert.ok(
      b.width >= 44 &&
        b.height >= 44 &&
        b.left >= b.boxLeft - 1 &&
        b.right <= b.boxRight + 1,
      JSON.stringify(b),
    );
  console.log("PASS mobile action geometry");
  const box = await run(() => {
    const b = card.shadowRoot
      .querySelector("#row-0-position")
      .getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  const initialValue = await run(
    () => card.shadowRoot.querySelector("#row-0-position").valueAsNumber,
  );
  const y = box.y + box.h / 2;
  await command("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: box.x + box.w * 0.25,
    y,
  });
  await command("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: box.x + box.w * 0.25,
    y,
    button: "left",
    buttons: 1,
    clickCount: 1,
  });
  await command("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: box.x + box.w * 0.75,
    y,
    button: "left",
    buttons: 1,
  });
  await settle();
  assert.deepEqual(await calls(), []);
  const selectedValue = await run(
    () => card.shadowRoot.querySelector("#row-0-position").valueAsNumber,
  );
  assert.ok(
    Number.isFinite(selectedValue) &&
      selectedValue !== initialValue &&
      selectedValue > 0 &&
      selectedValue < 100,
  );
  await command("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: box.x + box.w * 0.75,
    y,
    button: "left",
    buttons: 0,
    clickCount: 1,
  });
  await settle();
  const move = await calls();
  assert.equal(move.length, 2);
  assert.deepEqual(move.map((c) => [c.service, c.target.entity_id]).sort(), [
    ["set_cover_position", "cover.one"],
    ["set_cover_position", "cover.two"],
  ]);
  assert.ok(move.every((call) => call.data.position === selectedValue));
  console.log(
    "PASS shared slider dispatches only after release to both members",
  );
  const pointerClick = async (selector) => {
    const target = await evaluate(`(async () => {
      const root = card.shadowRoot, button = root.querySelector(${JSON.stringify(selector)});
      if (!button || button.disabled) throw new Error('Button missing or disabled');
      button.scrollIntoView({block:'center',inline:'center'});
      await new Promise(r => requestAnimationFrame(r));
      const box = button.getBoundingClientRect(), x = box.left + box.width/2, y = box.top + box.height/2;
      const hit = root.elementFromPoint(x,y);
      return {x,y,hit:hit === button || button.contains(hit)};
    })()`);
    assert.equal(target.hit, true, `Button is obscured: ${selector}`);
    await command("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: target.x,
      y: target.y,
    });
    await command("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: target.x,
      y: target.y,
      button: "left",
      buttons: 1,
      clickCount: 1,
    });
    await command("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: target.x,
      y: target.y,
      button: "left",
      buttons: 0,
      clickCount: 1,
    });
  };
  await pointerClick('[data-row="row-0"] > .inline-grid .stop');
  await settle();
  const stops = (await calls())
    .slice(2)
    .map((c) => [c.service, c.target.entity_id])
    .sort();
  assert.deepEqual(stops, [
    ["stop_cover", "cover.one"],
    ["stop_cover", "cover.two"],
    ["stop_cover_tilt", "cover.one"],
    ["stop_cover_tilt", "cover.two"],
  ]);
  console.log("PASS STOP targets supported channels for both members");
  await run(async () => {
    calls.length = 0;
    hass.states["cover.two"].state = "unavailable";
    card.hass = { ...hass };
    await card.updateComplete;
  });
  await settle();
  const state = await run(() => {
    const row = card.shadowRoot.querySelector('[data-row="row-0"]');
    return {
      text: [...row.querySelectorAll(":scope > .inline-grid .compact-status")]
        .map((n) => n.textContent)
        .join(" "),
      calls: calls.length,
    };
  });
  assert.match(state.text, /unavailable/i);
  assert.equal(state.calls, 0);
  await pointerClick(
    '[data-row="row-0"] > .inline-grid .inline-arrow[data-action="open"]',
  );
  await settle();
  assert.deepEqual(
    (await calls()).map((c) => [c.service, c.target.entity_id]),
    [["open_cover", "cover.one"]],
  );
  console.log("PASS unavailable member stays visible and receives no command");
  for (const layout of ["detailed", "inline"]) {
    await evaluate(`(async () => {
      calls.length = 0;
      for (const entity of Object.values(hass.states)) {
        entity.state = "open";
        entity.attributes.supported_features = 15;
        delete entity.attributes.current_tilt_position;
      }
      card.hass = {...hass};
      card.setConfig({type:"custom:advanced-cover-blind-card", layout:${JSON.stringify(layout)},
        show_tilt:false, blinds:[{name:"Pair", entities:[{entity:"cover.one"},{entity:"cover.two"}]}]});
      await card.updateComplete;
      card.shadowRoot.querySelector(".expand").click();
      await card.updateComplete;
    })()`);
    await settle();
    const shutter = await run(() => {
      const root = card.shadowRoot;
      return {
        sliders: [...root.querySelectorAll(".sliders")].map((grid) => ({
          count: grid.children.length,
          width: grid.getBoundingClientRect().width,
          slider: grid.firstElementChild.getBoundingClientRect().width,
        })),
        tilt: root.querySelectorAll(
          '[data-axis="tilt"],[data-progress-axis="tilt"],[data-reading-axis="tilt"]',
        ).length,
        text: root.textContent,
      };
    });
    assert.equal(shutter.sliders.length, 3);
    for (const grid of shutter.sliders) {
      assert.equal(grid.count, 1);
      assert.ok(grid.width > 0 && Math.abs(grid.width - grid.slider) < 1);
    }
    assert.equal(shutter.tilt, 0);
    assert.doesNotMatch(shutter.text, /tilt|unsupported/i);
    assert.deepEqual(await calls(), []);
    console.log(
      `PASS ${layout} position-only group, full width and no tilt warnings`,
    );
  }
  await run(async () => {
    hass.states["cover.two"].attributes.supported_features = 255;
    hass.states["cover.two"].attributes.current_tilt_position = 50;
    card.hass = { ...hass };
    card.setConfig({
      type: "custom:advanced-cover-blind-card",
      layout: "inline",
      blinds: [
        {
          name: "Mixed pair",
          entities: [
            { entity: "cover.one", show_tilt: false },
            { entity: "cover.two" },
          ],
        },
      ],
    });
    await card.updateComplete;
    card.shadowRoot.querySelector(".expand").click();
    await card.updateComplete;
  });
  await settle();
  const mixedTilt = await run(() =>
    [...card.shadowRoot.querySelectorAll("[data-row]")].map(
      (row) => row.querySelectorAll('[data-axis="tilt"]').length,
    ),
  );
  assert.deepEqual(mixedTilt, [0, 0, 1]);
  assert.deepEqual(await calls(), []);
  console.log(
    "PASS mixed group hides shared tilt, enabled member retains tilt",
  );
  // Both axes' actual percentages appear above all controls; ordinary
  // groups never show redundant help or eligibility confirmations.
  await run(async () => {
    for (const entity of Object.values(hass.states)) {
      entity.state = "open";
      entity.attributes.supported_features = 255;
      entity.attributes.current_position = 100;
      entity.attributes.current_tilt_position = 50;
    }
    card.hass = { ...hass };
    card.setConfig({
      type: "custom:advanced-cover-blind-card",
      layout: "inline",
      blinds: [
        {
          name: "Pair",
          entities: [{ entity: "cover.one" }, { entity: "cover.two" }],
        },
      ],
    });
    await card.updateComplete;
    card.shadowRoot.querySelector(".heading-details").click();
    await card.updateComplete;
  });
  for (const width of [280, 360, 800]) {
    await command("Emulation.setDeviceMetricsOverride", {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await settle();
    const layout = await run(() => {
      const row = card.shadowRoot.querySelector('[data-row="row-0"]');
      const rect = (selector) => {
        const { x, y, width, height } = row
          .querySelector(selector)
          .getBoundingClientRect();
        return { x, y, width, height };
      };
      return {
        header: rect(".inline-header"),
        heading: rect(".heading"),
        readings: rect(".inline-readings"),
        sliders: rect(".sliders"),
        actions: rect(".inline-actions"),
        icon: rect(".icon"),
        pos: row.querySelector('[data-reading-axis="position"] output')
          .textContent,
        tilt: row.querySelector('[data-reading-axis="tilt"] output')
          .textContent,
        controls: row.querySelector(".control-details").textContent,
        outputsBelow: row.querySelectorAll(".sliders output").length,
        calls: calls.length,
      };
    });
    const { header, heading, readings, sliders, actions, icon } = layout;
    assert.equal(layout.pos, "100%");
    assert.equal(layout.tilt, "50%");
    assert.equal(layout.outputsBelow, 0);
    assert.ok(icon.width > 0 && icon.height > 0);
    assert.ok(readings.x >= heading.x + heading.width - 1);
    assert.ok(sliders.y >= header.y + header.height - 1);
    assert.ok(actions.y >= header.y + header.height - 1);
    assert.ok(Math.abs(sliders.x - header.x) < 1);
    assert.ok(sliders.x + sliders.width <= actions.x + 1);
    assert.ok(actions.x + actions.width <= header.x + header.width + 1);
    assert.doesNotMatch(
      layout.controls,
      /release to send|Controls 2 of 2|Reported:/i,
    );
    assert.equal(layout.calls, 0);
    console.log(`PASS ${width}px two-line inline headers, quiet healthy group`);
  }
  // The new design layout has individual panes with actual reports, a
  // shared drag surface, and independent controls when the group expands.
  await command("Emulation.setDeviceMetricsOverride", {
    width: 360,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await run(async () => {
    calls.length = 0;
    hass.states["cover.one"].attributes.current_position = 70;
    hass.states["cover.two"].attributes.current_position = 40;
    card.hass = { ...hass };
    card.setConfig({
      type: "custom:advanced-cover-blind-card",
      layout: "design",
      position_step: 10,
      blinds: [
        {
          name: "Pair",
          entities: [
            { entity: "cover.one", design_mode: "cover" },
            { entity: "cover.two", design_mode: "blind" },
          ],
        },
      ],
    });
    await card.updateComplete;
  });
  await settle();
  const graphic = await run(() => {
    const row = card.shadowRoot.querySelector('[data-row="row-0"]');
    const input = row.querySelector(".design-position-input");
    const b = input.getBoundingClientRect();
    const buttons = row.querySelector(".buttons").getBoundingClientRect();
    return {
      panes: [...row.querySelectorAll(".design-pane")].map((p) => [
        p.dataset.designMode,
        p.dataset.position,
      ]),
      tilt: row.querySelectorAll('[data-axis="tilt"]').length,
      rect: { x: b.x, y: b.y, w: b.width, h: b.height },
      buttonsBelow: buttons.top >= b.bottom,
    };
  });
  assert.deepEqual(graphic.panes, [
    ["cover", "70"],
    ["blind", "40"],
  ]);
  assert.equal(graphic.tilt, 0);
  assert.ok(
    graphic.buttonsBelow && graphic.rect.h >= 150 && graphic.rect.w > 0,
  );
  assert.deepEqual(await calls(), []);
  const dragX = graphic.rect.x + graphic.rect.w / 2;
  const dragY = (fraction) => graphic.rect.y + graphic.rect.h * fraction;
  await command("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: dragX,
    y: dragY(0.2),
  });
  await command("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: dragX,
    y: dragY(0.2),
    button: "left",
    buttons: 1,
    clickCount: 1,
  });
  await command("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: dragX,
    y: dragY(0.7),
    button: "left",
    buttons: 1,
  });
  await settle();
  assert.deepEqual(await calls(), []);
  const preview = await run(() =>
    [...card.shadowRoot.querySelectorAll(".design-pane")].map((p) => [
      p.dataset.position,
      p.dataset.designPreview,
    ]),
  );
  assert.deepEqual(preview, [
    ["30", "true"],
    ["30", "true"],
  ]);
  await command("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: dragX,
    y: dragY(0.7),
    button: "left",
    buttons: 0,
    clickCount: 1,
  });
  await settle();
  const designCalls = await calls();
  assert.equal(designCalls.length, 2);
  assert.ok(
    designCalls.every(
      (c) => c.service === "set_cover_position" && c.data.position === 30,
    ),
  );
  const reports = await run(() =>
    [...card.shadowRoot.querySelectorAll(".design-pane")].map(
      (p) => p.dataset.position,
    ),
  );
  assert.deepEqual(reports, ["70", "40"]);
  console.log(
    "PASS graphical group drag previews and commits once to each member",
  );
  await run(async () => {
    calls.length = 0;
    card.shadowRoot.querySelector(".expand").click();
    await card.updateComplete;
  });
  await settle();
  const designAxes = await run(() =>
    [...card.shadowRoot.querySelectorAll("[data-row]")].map(
      (row) =>
        row.querySelectorAll(":scope > .design-controls [data-axis=tilt]")
          .length,
    ),
  );
  assert.deepEqual(designAxes, [0, 0, 1]);
  assert.deepEqual(await calls(), []);
  console.log(
    "PASS design group expansion preserves per-member modes and tilt",
  );
  await run(async () => {
    card.setConfig({
      type: "custom:advanced-cover-blind-card",
      layout: "design",
      blinds: [{ entity: "cover.two", design_mode: "blind" }],
    });
    await card.updateComplete;
    card.shadowRoot.querySelector(".design-position-input").focus();
  });
  await settle();
  // Keyboard uses the same release-only controller lifecycle.
  await command("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "ArrowUp",
    code: "ArrowUp",
    windowsVirtualKeyCode: 38,
  });
  await settle();
  assert.deepEqual(await calls(), []);
  assert.equal(
    await run(
      () => card.shadowRoot.querySelector(".design-pane").dataset.position,
    ),
    "50",
  );
  await command("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: "ArrowUp",
    code: "ArrowUp",
    windowsVirtualKeyCode: 38,
  });
  await settle();
  assert.equal((await calls())[0].service, "set_cover_position");
  assert.equal((await calls())[0].data.position, 50);
  console.log("PASS design position keyboard preview and commit");
  // v0.4.0: the horizontal gesture must not send a lift command.
  await run(async () => {
    calls.length = 0;
    hass.language = "fr-FR";
    hass.states["cover.two"].attributes.current_tilt_position = 50;
    hass.states["sun.sun"] = {
      entity_id: "sun.sun",
      state: "below_horizon",
      attributes: {},
    };
    card.hass = { ...hass };
    card.setConfig({
      type: "custom:advanced-cover-blind-card",
      layout: "design",
      columns: 2,
      design: { height: 220, shutter_color: "#b6bec7" },
      blinds: [
        {
          entity: "cover.two",
          design_mode: "blind",
          presets: [{ name: "Cinema", position: 15 }],
        },
        { entity: "cover.one", design_mode: "cover" },
      ],
    });
    await card.updateComplete;
  });
  await settle();
  const next = await run(() => {
    const row = card.shadowRoot.querySelector('[data-row="row-0"]');
    const r = row
      .querySelector(".design-position-input")
      .getBoundingClientRect();
    const cardRect = card.shadowRoot.querySelector("ha-card");
    return {
      x: r.x,
      y: r.y,
      w: r.width,
      h: r.height,
      lang: cardRect.lang,
      columns: getComputedStyle(cardRect).gridTemplateColumns.split(" ").length,
      light: row.querySelector(".design-pane").dataset.light,
    };
  });
  assert.equal(next.lang, "fr");
  assert.equal(next.columns, 1);
  assert.equal(next.light, "night");
  assert.equal(Math.round(next.h), 220);
  const x = (fraction) => next.x + next.w * fraction;
  const gestureY = next.y + next.h * 0.5;
  await command("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: x(0.2),
    y: gestureY,
    button: "left",
    buttons: 1,
    clickCount: 1,
  });
  await command("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: x(0.8),
    y: gestureY,
    button: "left",
    buttons: 1,
  });
  await settle();
  assert.deepEqual(await calls(), []);
  assert.equal(
    await run(() => card.shadowRoot.querySelector(".design-pane").dataset.tilt),
    "80",
  );
  await command("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: x(0.8),
    y: gestureY,
    button: "left",
    buttons: 0,
    clickCount: 1,
  });
  await settle();
  assert.equal((await calls()).length, 1);
  assert.equal((await calls())[0].service, "set_cover_tilt_position");
  assert.equal((await calls())[0].data.tilt_position, 80);
  await run(async () => {
    calls.length = 0;
    card.shadowRoot.querySelector(".preset").click();
    await card.updateComplete;
  });
  await settle();
  assert.equal((await calls()).length, 1);
  assert.equal((await calls())[0].data.position, 15);
  await command("Emulation.setDeviceMetricsOverride", {
    width: 900,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await settle();
  assert.equal(
    await run(
      () =>
        getComputedStyle(
          card.shadowRoot.querySelector("ha-card"),
        ).gridTemplateColumns.split(" ").length,
    ),
    2,
  );
  console.log(
    "PASS responsive grid, French, lighting, tilt gesture, and favorites",
  );
  await command("Browser.close").catch(() => {});
} finally {
  socket?.close();
  child?.kill();
  await new Promise((resolve) => server.close(resolve));
  await rm(resolvedProfile, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 200,
  }).catch((error) =>
    console.error(
      `Could not remove temporary browser profile ${profile}: ${error.message}`,
    ),
  );
}
