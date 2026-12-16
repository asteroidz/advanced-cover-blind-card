# Advanced Cover & Blind Card

A Home Assistant dashboard card for roller shutters and venetian blinds, with
full-width position controls, optional slat tilt, expandable groups and STOP controls.
Group readings show ranges and uncertainty. Loading or expanding the card never
synchronizes motors.

**About this fork (v0.2.0):** Based on [Advanced Blind Card](https://github.com/pekur/advanced-blind-card)
by Petr Kurka (MIT), version 0.1.1, commit
[`edbd004`](https://github.com/pekur/advanced-blind-card/commit/edbd00428e8b36430b550f6b61292891a99be4c4).
The original copyright, license and existing features are preserved.

This fork adds `show_tilt: false` for standard roller shutters, both individually
and in groups. It removes the tilt control and associated display warnings and
lets the position control occupy the entire slider area. It uses its own
custom element, `custom:advanced-cover-blind-card`, and JavaScript filename so
that it can coexist with the original card. It is not currently listed in the
default HACS catalog. Choose the default `detailed` layout or compact `inline` controls. See [compatibility and limits](#compatibility-and-limits)
for integration requirements and support limitations.

![Advanced Blind Card showing a single blind and an expanded group](images/advanced-blind-card.png)

Upstream example with simulated entities and generic names (tilt enabled).

## Contents

- [Installation and updates](#installation-and-updates)
- [Configuration](#configuration)
- [Command progress](#command-progress)
- [Visual and display settings](#visual-and-display-settings)
- [Slider steps](#slider-steps)
- [Layouts](#layouts)
- [Language, accessibility and visual editor](#language-accessibility-and-visual-editor)
- [Compatibility and limits](#compatibility-and-limits)
- [Development](#development)
- [License](#license)

## Installation and updates

### Marketplace / HACS installation (recommended)

After publishing this fork to a public GitHub repository named
`advanced-cover-blind-card` and creating a release:
For Home Assistant 2026.11 and later, open the repository through My Home
Assistant. Replace `YOUR_GITHUB_USERNAME` with the actual repository owner:

```text
https://my.home-assistant.io/redirect/marketplace_repository/?owner=YOUR_GITHUB_USERNAME&repository=advanced-cover-blind-card&category=plugin
```

Confirm adding the custom repository, then install **Advanced Cover & Blind Card**.
The older `hacs_repository` redirect supports both Marketplace and older HACS.

For older Home Assistant installations with HACS, open its three-dot menu,
select **Custom repositories**, enter the public repository URL, select
**Dashboard**, and add it. Then open the card and download it.

Check that there is one module resource for the fork. Marketplace uses
`/local/community/advanced-cover-blind-card/advanced-cover-blind-card.js`;
older HACS typically uses
`/hacsfiles/advanced-cover-blind-card/advanced-cover-blind-card.js`.
If the resource is YAML-managed, add it as instructed in the install dialog.

Fully reload the dashboard. Add a **Manual** card and paste the
[configuration below](#configuration), replacing the example entity IDs.

See the official [Marketplace dashboard publishing guide](https://contributors.home-assistant.io/marketplace/guides/dashboard/)
and [HACS documentation](https://www.hacs.xyz/docs/).

### Publishing the fork

Create a public GitHub fork of the original project named
`advanced-cover-blind-card`, and replace its source files with this archive's
contents. Remove the obsolete `dist/advanced-blind-card.js`. Do not copy
`node_modules`, local caches or a different repository's `.git` directory.
Keep the MIT license and upstream attribution.

Build and test the project as described in [Development](#development).
Commit and push the verified source and generated bundle. Create a GitHub release
tagged `v0.2.0`, attach `dist/advanced-cover-blind-card.js` as a release asset
(not the source ZIP), and publish the release. HACS is configured to use releases.
Set a GitHub description and topics (for example `home-assistant`, `lovelace`,
`roller-shutters`) and enable Issues. Add the public repository as explained above.
For default-catalog inclusion, wait for the HACS validation workflow to pass,
publish a full release, and submit a pull request to the `plugin` list in
[hacs/default](https://github.com/hacs/default), following the
[official submission requirements](https://contributors.home-assistant.io/marketplace/guides/catalog/).
Catalog acceptance is separate from making the repository available by URL.

### Updates

Use Marketplace or HACS to download an available update, then fully reload the dashboard
(for example Ctrl+F5 on desktop). Check the installed version in HACS; the
resource's cache query is not a version label. Use **Redownload** and the
version selector if you need a specific released version.

Save your card YAML before changing versions and check the release notes for
migration requirements. Keep only one active resource for this card.

### Manual installation

Use `dist/advanced-cover-blind-card.js` from this archive or the release asset
of the published fork, or [build it from source](#development). Copy the JS into `www/` within your
Home Assistant configuration directory. This is a dashboard resource, not a
`custom_components` integration.

Register one **JavaScript module** dashboard resource. For version 0.2.0:

```text
/local/advanced-cover-blind-card.js?v=0.2.0
```

Fully reload the dashboard, then add a **Manual** card using the
[configuration below](#configuration). On update, replace the JS file and change
the existing resource's query suffix to the new version or build hash before
reloading. Use a new cache suffix whenever you replace the JS file.

### Migrating from a manual installation to HACS

1. Save your card YAML, `/local/` resource URL and manual JS file.
2. Download the card through HACS as described above.
3. Remove the old `/local/` resource registration and keep the HACS resource.
   Verify that only one resource loads the card before reloading the dashboard.
4. Check loading, group expansion and the editor before issuing movement commands.

If loading fails, disable the HACS resource, restore the saved manual resource
and reload. Keep only one active resource. When changing versions, use compatible
YAML as described in the release notes.

## Configuration

```yaml
type: custom:advanced-cover-blind-card
show_buttons: true
blinds:
  - entity: cover.example
    name: Office blind
  - name: Living room pair
    entities:
      - entity: cover.living_left
        name: Left
      - entity: cover.living_right
        name: Right
    expandable: true
```

### Roller shutters without tilt

```yaml
type: custom:advanced-cover-blind-card
show_tilt: false
blinds:
  - name: Living room pair
    entities:
      - entity: cover.living_left
      - entity: cover.living_right
  - entity: cover.bedroom
    name: Bedroom
```

With `show_tilt: false`, the position slider uses all available slider width
in both layouts. Open, Close, STOP, position reports, progress, group expansion
and genuine position errors remain available.

Settings inherit from the card to each row/group and then to individual
members. The default `true` preserves the original tilt display. Set
`show_tilt: false` on an individual row or member to hide just that control.
The group tilt control is hidden if the group or any of its members explicitly
or through inheritance disables tilt. Enabled members retain their own tilt
controls when expanded. Set `show_tilt: true` on a row or member to override
a parent setting. Hidden tilt controls do not issue tilt target commands;
STOP continues to use the entity's actually supported stop channels.

To migrate YAML from the original card, change only its `type` to
`custom:advanced-cover-blind-card`, then add `show_tilt: false` where needed.
The `blinds` configuration key is unchanged.

`blinds` requires at least one row, in display order. Each row uses either `entity`
or `entities`, never both. A group needs at least two members, each using `entity`
and optional `name`; nested groups are not supported. Every entity ID may occur
only once within a card. A missing entity is shown as a runtime problem.

`name` is optional; individual motors fall back to the Home Assistant entity name.
Unnamed groups show their member count. `show_buttons` defaults to `true` and can
be overridden per row or group member. **`show_buttons: false` hides only
Open / Close; STOP remains visible**, with the same capability and availability
checks.
Groups start collapsed; `expandable` defaults to `true`, and `false`
hides the expansion control. Expansion is local UI state and never moves motors.
The [visual editor](#language-accessibility-and-visual-editor) supports global options;
covers, groups and member overrides use YAML.

Group readings show the actual range (such as 40–60%), plus unknown, unavailable,
or unsupported members. They never substitute an average. Group sliders select an
explicit target; reported values remain visible while previewing. An unknown or
mixed tilt has no invented single angle. Releasing a group slider sends the same
target separately to each eligible member. Skipped members and failures are
reported; accepted commands do not prove that a motor physically reached its target.
Expanded member controls affect only that member. Errors remain visible when
collapsed. A group STOP attempts every independently supported stop channel.
There is no retry, rollback, automatic synchronization, or automatic tilt restoration
after STOP. Motor mechanics may change tilt during height travel or stopping.

Position uses Home Assistant percentages: **0% = fully closed, 100% = fully open**.
Tilt also uses HA values from 0 to 100, but their physical meaning depends on the
cover integration and motor. The card does not convert these service values into
measured angles.

Slider movement previews locally; releasing the pointer or a slider key sends one
command. Escape or a cancelled pointer gesture discards the preview. Incoming state updates do not
interrupt an active edit. A keyboard edit also commits on focus loss.
Switching away from the page or losing pointer capture discards an active drag.

Both layouts use a graduated tilt scale. It
illustrates the configured visual mapping across the track, not a measured
physical angle; service values are never inverted.
Unknown values are labeled and cannot send slider commands. Actions require the
entity's matching capability, an available service, and a connected Home Assistant.
STOP independently invokes supported lift-stop and tilt-stop services and remains
available while movement requests await a response. Errors are shown in the card.
Rendering, initialization, and state updates never command a motor.

## Command progress

Position and tilt retain the last sent target separately from the HA-reported
reading. Status distinguishes sending, waiting for state, HA-reported movement,
an exactly reported target, a near result, interruption, and uncertainty. Service
acceptance does not confirm physical completion. An initially matching value is
labelled as already reported; subsequent external changes make completed results
historical. Group progress counts members separately, including skipped, failed,
and individually replaced targets. Mixed readings remain ranges.
Collapsed groups also show current individual targets and their live results,
separately from the last common target. An individual target never becomes an
implied common target for the group.

A fresh relevant HA reading within two percentage points
of the target is labelled **near**. Once the service accepts the command and the
reading and state remain stable for two seconds without HA reporting movement,
it is marked **within tolerance**. The actual HA value remains visible. This is
an estimate based on HA data, not proof that the motor physically stopped.
After 120 seconds without confirmation, the result is unconfirmed; this UI deadline
does not release pending service requests or send any command. Later HA data can
clarify the result. STOP interrupts tracked goals and reports service responses
without claiming physical rest. A cover's opening/closing state does not prove
tilt movement. No travel time or physical progress percentage is estimated.

Progress messages follow the HA language (Czech or English, English fallback)
and movement indicators respect reduced-motion preferences. Tracking is local to
the current card instance and is cleared on configuration replacement or removal.

## Visual and display settings

The following options inherit **card → row → group member**. A child overrides
only explicitly supplied fields. Names, entity IDs, and `expandable` do not inherit.

| Option                  | Default                                | Effect                                                                    |
| ----------------------- | -------------------------------------- | ------------------------------------------------------------------------- |
| `tilt_visual.mode`      | `single`                               | Preset: `single` or `bidirectional`                                       |
| `tilt_visual.min_angle` | `-90`                                  | Minimum illustrative angle, from `-90` to `90`                            |
| `tilt_visual.max_angle` | `0` for single, `90` for bidirectional | Maximum angle; must exceed the minimum                                    |
| `tilt_visual.invert`    | `false`                                | Reverse visual mapping only                                               |
| `show_tilt`             | `true`                                 | Show tilt controls and reports; false uses full slider width for position |
| `show_buttons`          | `true`                                 | Show Open / Close; STOP remains                                           |
| `show_name`             | `true`                                 | Show the heading name                                                     |
| `show_state`            | `true`                                 | Show the ordinary idle state                                              |
| `show_values`           | `true`                                 | Show ordinary idle percentage labels                                      |
| `layout`                | `detailed`                             | `detailed` or `inline`; inherits to rows/members                          |

Angles use **0° = horizontal** and ±90° = vertical. The default single range
−90°→0° maps 0% to vertical and 100% to horizontal in the illustration.
Bidirectional −90°→90° is horizontal at 50% and vertical at both ends.
Custom ranges map linearly; inversion reverses
the visual input. **HA percentages, slider steps and outgoing commands never invert.**

Merge explicit visual fields before filling preset defaults. An explicit parent
bound stays inherited even when a child changes mode. To let a child use its full
preset, omit parent bounds or override them at the child. Every level must be valid;
a child cannot repair invalid parent settings. Nulls, alternative option names and coerced types
are rejected; `tilt_visual: {}` simply inherits.

```yaml
type: custom:advanced-cover-blind-card
show_buttons: false
tilt_visual:
  mode: single
blinds:
  - entity: cover.office
    show_values: false
  - name: Living room pair
    tilt_visual:
      mode: bidirectional
    entities:
      - entity: cover.living_left
      - entity: cover.living_right
        tilt_visual:
          invert: true
        show_buttons: true
```

In this example STOP remains everywhere; the right member also shows Open / Close.
The two member maps differ, so their shared tilt scale is indeterminate even if their
reported percentages match. Member previews use their own maps. Equal effective
maps can share a preview even if their preset names differ. Mixed or unknown data
still use ranges or uncertainty, without an averaged or invented angle.

Hiding names preserves accessible names and member identification in results/errors.
Hiding state or values never suppresses movement, mixed/unknown readings, errors,
previews, unresolved goals or the numeric context in progress panels. STOP remains
available during a pending movement request.

## Slider steps

Both sliders default to **10 percentage points**. For fine-grained target
selection, set the corresponding step to `1`.
Configure the axes independently:

```yaml
position_step: 10
tilt_step: 10
```

Allowed numeric steps are `1`, `2`, `4`, `5`, `10`, `20`, `25`, `50`, and `100`.
They divide the full range so both 0 and 100 remain selectable. These options
inherit from the card to a row and then to a member. The visual editor changes
the two global options; choose Default to remove an explicit global value.
Set row/member overrides in YAML.

A group slider chooses one target using the group's step and sends that same
target to every eligible member. A member's step applies to its own slider.
Reported values, ranges, slat illustrations and progress retain exact HA values:
9% stays 9%. The native slider thumb can rest on the nearest grid value while
its text and accessible report remain exact. A first arrow-key edit selects
the adjacent grid target (for example, 9 → 10 when increasing with step 10).
Home and End choose 0 and 100. Commands still wait for interaction completion;
loading, changing steps and state updates never send commands. Progress tolerances
are independent of the step size.

## Layouts

The default `layout: detailed` uses the tile layout. Both layouts use filled
position tracks and graduated tilt sliders. The optional
`layout: inline` keeps both sliders, supported STOP and Open / Close controls
in one row when space permits. On narrow cards the sliders move below the
heading. The group arrow expands directly to members, whose layout inherits from
the group unless explicitly overridden.

The tilt bar uses a fixed graduated lamella scale based on the configured angle
and inversion. Mixed or
incomplete group readings are also shown in full below the row; unknown readings
or incompatible mappings do not invent a common angle. Targets appear above the
bar, without text covering the track. Settled successful results return the row
to its ordinary state; full details remain available from the heading. A
tolerance result that later becomes historical is visible again. Pending responses,
failures and unconfirmed results remain visible.
Native slider gestures, RTL direction and release-only dispatch are preserved.
In the inline layout, select the heading
to open the full detail; opening it cancels unfinished slider previews without
sending them. Step settings do not round HA reports.

```yaml
type: custom:advanced-cover-blind-card
layout: inline
blinds:
  - name: Living room pair
    entities:
      - entity: cover.living_left
      - entity: cover.living_right
        layout: detailed
  - entity: cover.office
```

In the inline layout, `show_buttons: true` shows direct **↑ / ↓**
buttons at all widths: side by side at 430 px or narrower, stacked above that.
Mobile arrows and STOP have 44 × 44 px targets; the stacked desktop arrows are
44 × 28 px. The name column is narrower on desktop to leave more space for sliders.
With `show_buttons: false`, arrows are hidden while STOP remains directly accessible,
including while a movement response is pending. Expanding a group sends no command;
direct arrows cancel an unfinished slider preview before sending their own command.

Inline layout, rendered with simulated Home Assistant entities:

| Phone, dark theme                                                                             | Desktop, light theme                                                                         |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| ![Mobile inline card with an expanded group and direct arrows](images/inline-mobile-dark.png) | ![Desktop inline card with direct arrows and wider sliders](images/inline-desktop-light.png) |

Expanded members, long names, errors, motion and unresolved targets can increase
the height. Important readings and results remain visible;
ordinary idle gesture instructions stay available to assistive technology.

### Detailed tile layout

The position and tilt controls sit side by side, switching to a single column
in a narrow card. With tilt disabled, position fills the slider area. Expanded members use a separate background, and supported STOP
remains available with Open / Close
hidden. This layout uses the existing configuration options.

An incomplete group reading shows a compact range with `+ ?`; the full uncertainty
and eligibility explanations remain below the sliders. During interaction, the
preview target and reported values appear below the controls. Progress for each
axis spans the row and retains individual member results when the group is collapsed.

## Language, accessibility and visual editor

The card and editor use Czech for `hass.language` values such as `cs` or `cs-CZ`,
and English for other languages. Entity names and states use Home Assistant's
public formatters when available. Custom names and errors returned by HA services
are preserved. Language changes do not send commands or reset an active gesture.

Sliders support native keyboard interaction; release the key or finish interaction
to send, and use Escape to cancel. Group controls distinguish a chosen target from
reported ranges. Numeric outputs have live announcements disabled; progress
changes use polite announcements. Names remain accessible when headings are hidden,
and expansion retains focus on its button. Screen-reader compatibility is not
guaranteed.

The visual editor for an existing card changes only global `layout`, `show_buttons`,
`show_name`, `show_state`, `show_values`, `show_tilt`, `position_step`, `tilt_step`, and
`tilt_visual` options. Edit `blinds`,
groups and member overrides in YAML. Their configuration and dashboard layout and
visibility metadata are preserved when global options change. Row/member overrides
still take precedence. There is no automatic entity selection or card-picker setup.

Select **Default** to remove a global override; empty angle fields remove explicit
bounds. Display flags default to true, `mode` to `single`, and `invert` to false.
Changing mode preserves explicit angles and otherwise uses that mode's bounds.
Invalid or incomplete numbers remain local until the complete configuration is
valid. Unsupported source YAML is reported for correction in YAML, without repair
or removal of its fields. Loading, rendering, validation and passive preview
updates never send motor commands.

## Compatibility and limits

The card requires Home Assistant `cover` entities. Position and tilt controls
use `current_position`, `current_tilt_position` and the entity's supported
features. Actions also require the corresponding `cover` service to be available.
Missing, unknown or unavailable data is shown explicitly; unsupported controls
cannot send commands. STOP uses each independently supported stop channel.
- **Integrations:** compatibility depends on the capabilities and state updates
  exposed by the integration. A visual tilt mapping does not change motor behavior
  or add features the integration does not support.
- **Groups:** configure member entities directly in `entities`. The card sends
  commands separately, reports partial failures and never treats a group as an
  atomic operation. There is no automatic retry or corrective movement.
- **Progress:** a stable HA reading within tolerance is an estimate of target
  attainment, not proof of physical rest. Service acceptance, including STOP
  acceptance, does not prove that a motor reached its target or stopped.
  See [command progress](#command-progress).
- **Browsers and accessibility:** the UI uses native range inputs, CSS container
  queries and themed controls. Support is not guaranteed across every browser,
  WebView or screen reader.
- **Versions:** no minimum supported HA or HACS version is specified. The card
  does not guarantee compatibility with every integration or device.

## Development

Use Node.js 24 or newer and pnpm 11.25.0.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
pnpm test
```

Run the build before tests. The Node runner tests configuration, capabilities,
command dispatch, gesture cancellation, pending requests, and stale results using
the same TypeScript helpers as the card. It also checks that the browser bundle
parses and has no external runtime dependencies. No DOM emulator, TypeScript loader,
or extra test framework is used. Node tests do not establish browser or device
compatibility; those require separate checks.

An optional smoke suite exercises a real local Chromium-based browser against a
loopback-only simulated HA fixture. Build first, then run:

```sh
pnpm test:browser
```

It uses Node's built-in APIs and an existing Chrome, Chromium or
Edge installation, without a new test library. If the browser is not in a
standard location, set `CHROME_PATH` to its executable. A missing browser or a
bundle with outdated code or version fails the command rather than skipping it.
License notices are checked separately by `pnpm test`. The suite covers passive group
expansion, a mixed range, mobile geometry, release-only group dispatch, STOP and
an unavailable member, plus position-only and mixed-tilt groups. It does not replace tests on real devices, screen readers
or browsers outside the Chromium family. It runs separately from `pnpm test`.
The bundle is written to `dist/advanced-cover-blind-card.js`. This single generated file
is tracked for initial HACS repository validation; commit the freshly built bundle
with source changes that affect it. It uses LF line endings to preserve its bytes
across checkouts and is excluded from Biome's source checks. Other generated files
remain ignored. A release asset must match this built file byte for byte.

TypeScript checks the source, Lit supplies reactive web components, esbuild produces
a single browser ES module with Lit included, and Biome handles linting and
formatting. pnpm is pinned in `package.json`.

[HACS validation](.github/workflows/hacs.yml) runs on pushes, pull requests,
a daily schedule and manual dispatch, without ignored checks. It validates HACS
repository requirements; it does not run the local build, Node tests or browser
smoke suite. Run those commands locally as described above. No development server
is included.

The esbuild dependency's install script is explicitly disabled in
`pnpm-workspace.yaml`. The build uses its platform binary installed through optional
dependencies; no dependency install script needs approval.

Working notes and handoffs belong in the Git-ignored `.codex-handoffs/` directory.

## License

[MIT](LICENSE), copyright 2026 Petr Kurka. The standalone JS includes the complete
project license and BSD-3-Clause notices for its bundled Lit packages. Build
metadata identifies the actual bundled package versions. The package remains
private; this project does not publish an npm package.
