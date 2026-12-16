# Advanced Cover & Blind Card

A Home Assistant dashboard card for roller shutters, venetian blinds and other cover entities. Control individual covers or expandable groups, with optional slat tilt and a full-width position slider when tilt is disabled.

Fork of [Advanced Blind Card](https://github.com/pekur/advanced-blind-card) by Petr Kurka.

## Features

- Individual and grouped cover controls.
- Expandable groups with independent member controls.
- Optional tilt controls, configurable for the entire card, a group or an individual cover.
- Full-width position slider for roller shutters without tilt.
- Open, Close and STOP controls.
- Detailed, compact two-line inline and graphical design layouts.
- Configurable position and tilt slider steps.
- Actual position ranges for groups instead of misleading averages.
- Target progress and feedback for unavailable members, unsupported actions and command failures.
- Favorites for position and/or tilt, on individual covers or groups.
- Responsive grid with up to four columns.
- Custom window dimensions, colors and corner radius.
- Day/night lighting using the Sun integration or a lux sensor.
- Vertical position and horizontal tilt gestures, with optional report-driven animation.
- English, Czech and French localization, with Home Assistant's theme colors.

![Detailed card with an individual blind and an expanded group](images/advanced-blind-card.png)

_Screenshot from the original project, showing the interface with tilt enabled._

## Configuration

### Roller shutters

Disable tilt globally to use the whole slider area for position control.

```yaml
type: custom:advanced-cover-blind-card
show_tilt: false
layout: inline
position_step: 1
blinds:
  - entity: cover.bedroom
    name: Bedroom
  - name: Living room
    expandable: true
    entities:
      - entity: cover.living_left
        name: Left
      - entity: cover.living_right
        name: Right
```

Position uses Home Assistant's standard percentages: 0% is fully closed and 100% is fully open.

### Blinds and mixed groups

Tilt is enabled by default. Override `show_tilt` for individual covers or members within a group.

```yaml
type: custom:advanced-cover-blind-card
blinds:
  - entity: cover.office_shutter
    name: Office shutter
    show_tilt: false
  - name: Living room
    entities:
      - entity: cover.living_shutter
        show_tilt: false
      - entity: cover.living_blind
        show_tilt: true
```

When a group or any of its members has tilt disabled, the group's shared tilt slider is hidden. Members with tilt enabled retain their own tilt controls when expanded. Position controls remain available for the group and its members.

### Graphical design layout

Use `layout: design` to show window illustrations. Each entity chooses its own
`design_mode: cover` (roller shutter, the default) or `design_mode: blind`
(venetian blind with tiltable slats). This setting is not accepted at card or
group level.

```yaml
type: custom:advanced-cover-blind-card
layout: design
position_step: 1
blinds:
  - entity: cover.bedroom
    name: Bedroom
    design_mode: cover
  - name: Living room
    entities:
      - entity: cover.living_shutter
        design_mode: cover
      - entity: cover.living_blind
        design_mode: blind
        tilt_step: 5
```

Drag vertically on the window illustration to preview a position: the top is
100% open and the bottom is 0% closed. A command is sent only on release.
Actual reported values remain visible, and the illustration does not simulate
physical movement after a command. The graphical blind changes its slat
appearance with tilt; drag horizontally on the illustration or use its separate tilt control. Horizontal drags on non-tiltable shutters are ignored. Cover mode hides tilt in
the design layout, while blind mode respects `show_tilt`.

Groups show each member's individual window. Drag the grouped illustration
to select a common position, or expand the group to operate members separately.
Collective tilt is available only when all members are blinds with tilt enabled.
The Open, STOP and Close controls remain below the graphical controls.

### Favorites

Add up to 12 named presets to an individual entity or a group. Presets are
not inherited by members and use exact integer percentages, independently of
slider steps. Both axes must be supported for a combined preset.

```yaml
type: custom:advanced-cover-blind-card
layout: design
columns: 3
blinds:
  - entity: cover.bedroom
    design_mode: cover
    presets:
      - name: Daylight
        position: 80
      - name: Cinema
        position: 15
      - name: Night
        position: 0
  - entity: cover.office
    design_mode: blind
    presets:
      - name: Privacy
        position: 30
        tilt: 20
      - name: Horizontal slats
        tilt: 100
```

Combining position and tilt sends the position first and waits until all
controlled members report an idle position within two percentage points of the
target, for up to 120 seconds after the service response. Tilt is not sent if
the first request fails, a required axis is unavailable, the wait times out,
or the sequence is cancelled (including a new interaction, STOP, disconnection
or leaving the card). Home Assistant reports are not proof of physical
completion. The separate tilt slider remains available.

### Responsive grid and design styling

```yaml
type: custom:advanced-cover-blind-card
layout: design
columns: 3
design:
  height: 220
  width: 300
  shutter_color: "#b6bec7"
  frame_color: "#575f68"
  glass_color: "#c5e0ef"
  border_radius: 12
  light_mode: auto
  light_entity: sun.sun
  animate: true
  tilt_gesture: true
blinds:
  - entity: cover.bedroom
    design_mode: cover
  - entity: cover.office
    design_mode: blind
    design:
      shutter_color: "#dcc8a9"
  - entity: cover.living_room
    design_mode: cover
```

`columns` is the maximum number of top-level rows per line (1–4). Columns
reduce automatically on narrow screens. Design options inherit individually
from the card to groups and members. A grouped illustration shares the group's
height and width for a consistent drag surface; member dimensions apply when
displayed separately, while colors and lighting can differ within the group.

| Design option   | Default               | Description                                                                                |
| --------------- | --------------------- | ------------------------------------------------------------------------------------------ |
| `height`        | Responsive            | Height in pixels (120–600)                                                                 |
| `width`         | Full available width  | Maximum width in pixels (100–800)                                                          |
| `border_radius` | 12                    | Corner radius in pixels (0–40)                                                             |
| `shutter_color` | Default slat palette  | Hex color `#RGB` or `#RRGGBB`                                                              |
| `frame_color`   | Theme-derived         | Hex color                                                                                  |
| `glass_color`   | Default glass palette | Hex color                                                                                  |
| `light_mode`    | `auto`                | `auto`, `day`, `night` or `off`                                                            |
| `light_entity`  | `sun.sun`             | Sun entity or illuminance sensor (unit `lx`)                                               |
| `light_max`     | 10000                 | Lux value for maximum daylight intensity (1–200000)                                        |
| `animate`       | `true`                | Short transitions between reported positions and tilts; respects reduced-motion preference |
| `tilt_gesture`  | `true`                | Enable horizontal dragging on tiltable illustrations                                       |

Automatic lighting is neutral if its entity is missing or unavailable; a lux
sensor uses a night appearance below 10 lx and daylight intensity up to
`light_max`. The indicator describes the configured source, not a sensor
inside the shutter. No movement progress is extrapolated from time.

The visual editor exposes global columns and appearance settings and individual
illustration modes. Define favorites and per-row style overrides in YAML.

### Options

| Option                  | Default                                | Description                                                     |
| ----------------------- | -------------------------------------- | --------------------------------------------------------------- |
| `type`                  | Required                               | `custom:advanced-cover-blind-card`                              |
| `blinds`                | Required                               | List of cover entities and groups                               |
| `entity`                | —                                      | Home Assistant cover entity ID for a single row or group member |
| `entities`              | —                                      | List of at least two members for a group                        |
| `name`                  | Entity name                            | Custom display name; unnamed groups show their member count     |
| `expandable`            | `true`                                 | Allow a group to be expanded                                    |
| `columns`               | `1`                                    | Maximum responsive columns (card only, 1–4)                     |
| `presets`               | —                                      | Named position and/or tilt favorites (row or group only)        |
| `design`                | —                                      | Graphical appearance and gesture settings                       |
| `layout`                | `detailed`                             | `detailed`, `inline` or `design`                                |
| `design_mode`           | `cover`                                | Entity only: `cover` or `blind` in design layout                |
| `show_tilt`             | `true`                                 | Show tilt controls and reports                                  |
| `show_buttons`          | `true`                                 | Show Open and Close; STOP remains available                     |
| `show_name`             | `true`                                 | Show the row name                                               |
| `show_state`            | `true`                                 | Show the ordinary idle state                                    |
| `show_values`           | `true`                                 | Show ordinary idle percentage labels                            |
| `position_step`         | `10`                                   | Position slider step in percentage points                       |
| `tilt_step`             | `10`                                   | Tilt slider step in percentage points                           |
| `tilt_visual.mode`      | `single`                               | `single` or `bidirectional`                                     |
| `tilt_visual.min_angle` | `-90`                                  | Minimum illustrative angle                                      |
| `tilt_visual.max_angle` | `0` for single, `90` for bidirectional | Maximum illustrative angle                                      |
| `tilt_visual.invert`    | `false`                                | Reverse the visual tilt mapping only                            |

Display options and slider settings inherit from the card to each row or group, and then to individual group members. A child can override inherited options. Names, entity IDs and `expandable` do not inherit.

Each row must define either `entity` or `entities`, not both. Nested groups and duplicate entity IDs within one card are not supported.

Allowed slider steps: `1`, `2`, `4`, `5`, `10`, `20`, `25`, `50`, `100`. Steps affect target selection, not the precision of reported entity values.

### Tilt visualization

The tilt scale is illustrative and does not change the underlying cover service values. The default `single` preset maps 0–100% to −90°–0°; `bidirectional` maps to −90°–90°, with horizontal slats at 50%. Custom angles must be between −90° and 90°, and the maximum must exceed the minimum. Explicit parent bounds remain inherited even when a child changes preset.

```yaml
type: custom:advanced-cover-blind-card
tilt_visual:
  mode: bidirectional
  invert: false
blinds:
  - entity: cover.office_blind
    tilt_step: 5
```

## Layouts

| Detailed                                             | Inline                                                                             |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Position and tilt side by side, with controls below. | Name, state and percentages on the first line; sliders and controls on the second. |
| With tilt disabled, position fills the slider area.  | With tilt disabled, position fills the available slider area.                      |

All three layouts support expandable groups. Inline places the cover icon, name and state on the left of the header and reported position and tilt percentages on the right. Sliders, up/down, STOP and group expansion controls use the full row underneath. Healthy groups no longer display redundant eligibility or slider-release instructions; actual issues and command progress remain visible.

## Visual editor

The visual editor supports global layout, display flags (including Show tilt), slider steps and tilt visualization. When design is used, it also offers illustration choices for each relevant entity. Define covers, groups and other per-member overrides in YAML. Selecting Default removes an explicit global override.

## Group behavior and command feedback

- Group controls send the selected target separately to each eligible member.
- Expanded member controls affect only that member.
- Group readings preserve actual ranges, mixed states and unavailable members.
- STOP remains available even when Open and Close buttons are hidden, and uses the independently supported stop services.
- Sliders send commands when an interaction is confirmed, rather than continuously while dragging. Loading the card or expanding groups never moves motors.
- The card distinguishes a requested target from the reported position, and shows movement, partial failures and unconfirmed results.

A near result is within two percentage points of the target. A stable near reading can be marked within tolerance after two seconds; after 120 seconds without confirmation the target is unconfirmed. These are estimates based on Home Assistant readings, not proof of physical movement or rest.

## Compatibility

This card works with Home Assistant `cover` entities. Features depend on the position, tilt, state and supported services provided by each cover integration. Disabling tilt does not change the physical device or its reported capabilities.

The original card's tilt behavior remains the default. To switch an existing configuration to this fork, use `type: custom:advanced-cover-blind-card`. The `blinds` configuration key remains unchanged.

## Credits and license

This project is a fork of [Advanced Blind Card](https://github.com/pekur/advanced-blind-card) by **Petr Kurka**, based on version 0.1.1 ([upstream commit edbd004](https://github.com/pekur/advanced-blind-card/commit/edbd00428e8b36430b550f6b61292891a99be4c4)). It adds configurable tilt visibility, new layouts, graphical controls, favorites, responsive styling and French localization while preserving the original project's group features.

Licensed under the [MIT License](LICENSE). Original copyright and bundled dependency licenses are preserved.
