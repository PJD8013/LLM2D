# LLM2D

[![CI](https://github.com/PJD8013/LLM2D/actions/workflows/ci.yml/badge.svg)](https://github.com/PJD8013/LLM2D/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**English** | [한국어](README.ko.md)

**AI-driven 2D skeletal animation for slot games.** Claude rigs and animates your art through
[MCP](https://modelcontextprotocol.io) tools and checks its own work by rendering frames, a person
polishes the result in a timeline editor, and games play it with a small PixiJS 8 runtime that has
drop-in [pixi-svelte](https://github.com/StakeEngine/web-sdk) components for Stake Engine games. The
format and the runtime are open and MIT-licensed, so there are no editor or runtime license fees.

![A jump animation Claude made through the MCP tools](docs/images/mcp-fox-jump.png)

## How it works

```
art ─ layered PSD ────────────────────────────────────────┐
    └ one flat picture (PNG/JPEG/WebP) ─► auto split ─► PSD ┘     docs/split.md
                                   │
                                   ▼
  auto rigging: place the joints; meshes, chain bones and weights     docs/rigging.md
  are generated, then a bend test exercises every joint
                                   │
                                   ▼
  Claude writes the animations with MCP tools, renders frames        docs/mcp.md
  and fixes what looks wrong
                                   │  the same animations.json
                                   ▼
  a person polishes them in the timeline editor                      docs/editor.md
                                   │
                                   ▼
  export for games (texture atlas) ─► plays in a Stake Engine game   docs/stake.md
                                      (PixiJS 8 / pixi-svelte)
```

The documentation in [`docs/`](docs) is written in Korean.

## Highlights

- **Rig from a single flat picture.** No layers needed: the background is removed, the picture is cut
  into numbered colour regions, outlines go to the part in front, glows and shadows become translucent
  layers, and areas hidden behind front parts are rebuilt (the layers stack back to the input picture
  pixel for pixel). Painted art without outlines, where an arm and the body share one colour, is split
  by joint positions instead: each part grows from its bones and stops at shading lines and trim.
- **Auto rigging from a PSD.** Reads layer masks, clipped shading layers, groups and 16/32-bit
  documents; builds meshes from the alpha contour, places chain bones along the middle of tails, hair
  and scarves, and computes geodesic skin weights that do not leak across gaps. Alternate art
  (`eyes_closed`) and clipping (a shine clipped to its symbol) are set up from layer names and the spec.
- **Bend test.** Before anything is animated, every joint and IK chain is rotated, crouched and swung,
  and folds, collapses and overstretching are reported with rendered sheets.
- **MCP server for Claude.** 18 tools: create a project, split a flat picture, rig, describe the
  skeleton, animate with presets or keys, render frames to look at, validate and export. It connects
  to [Claude Code](https://www.anthropic.com/claude-code) through [`.mcp.json`](.mcp.json).
- **Motion presets.** 18 presets for symbols (idle, land, win, anticipation, big-win title, shine sweep)
  and characters (sway, breathe, blink, talk, nod, wave, jump), mergeable into one animation.
- **Timeline editor.** Drag bones to key poses, move and copy keys, edit Bézier curves, slots and
  events, onion skin and undo. It saves the same `animations.json` the MCP tools write and reloads when
  Claude changes it.
- **Runtime.** A validator that names the exact path of every error and how to fix it, two-bone and
  aim IK, mesh skinning, about 30 easing curves, and tracks with crossfades, queues and events behind a
  spine-ts-shaped API (`state.setAnimation(0, 'win', true)`). A PixiJS 8 actor and asset loader,
  pixi-svelte components, and atlas export with edge extrusion.
- **Tested in a real game.** A patch for Stake Engine's official web-sdk sample game `lines` replaces
  one of its symbols with an LLM2D coin ([`examples/stake-lines`](examples/stake-lines)).

| Timeline editor | Splitting one flattened picture back into parts |
|---|---|
| ![Timeline editor](docs/images/editor.png) | ![Original layers vs. split layers](docs/images/split-compare.png) |

## Quick start

Requirements: Node.js 22.18 or later and pnpm. TypeScript runs directly (no build step). Rendering
uses Playwright's Chromium.

```bash
pnpm install
```

```bash
pnpm exec playwright install chromium
```

```bash
pnpm dev   # viewer with the samples at http://localhost:5173
```

### Let Claude do it

Start Claude Code in the repository folder; the `llm2d` MCP server connects automatically
([`docs/mcp.md`](docs/mcp.md)).

```bash
claude
```

Then ask, for example:

- "Create a character project in out/projects/fox from samples/kit/source/kit.psd and rig it: a chain
  for the tail, IK for the legs."
- "Split this picture (fox.jpg) into body parts and make it a character."
- "Give fox an idle, a wave and a jump." Then polish them with `pnpm editor out/projects/fox`.
- "Validate it and export it to ../my-game/static/assets/llm2d."

### Commands

| Task | Command |
|---|---|
| Polish animations (http://127.0.0.1:5174, this machine only) | `pnpm editor [project folder]` |
| Flat picture to a region map / a layered PSD | `pnpm split regions <picture>` / `pnpm split build <picture> --spec split.json` |
| Inspect / rig a PSD | `pnpm rig inspect <psd> --spec rig.json` / `pnpm rig build <psd> --spec rig.json --out <folder>` |
| Frames / bend test sheets | `pnpm render --file kit/kit.l2d.json --anim cheer` / `pnpm render --file kit/kit.l2d.json --bend` |
| Call the MCP tools from a terminal | `pnpm mcp:call list` |
| Export for games (atlas) | `pnpm export <file.l2d.json> --out <folder>` |
| Package tarballs to install in a Stake game | `pnpm pack:lib` |
| Apply to the Stake web-sdk `lines` game | `pnpm stake:lines apply ../web-sdk` |
| Reel demo (http://localhost:5180) | `pnpm --filter @llm2d/reel-demo dev` |
| Regenerate the samples | `pnpm samples` |
| Checks (same as CI) | `pnpm test && pnpm typecheck && pnpm validate` |

## Use it in a game (PixiJS 8)

```ts
import { Application } from 'pixi.js';
import { Llm2dActor, loadLlm2d } from '@llm2d/pixi';

const app = new Application();
await app.init({ resizeTo: window });

const bolt = new Llm2dActor(await loadLlm2d('/assets/bolt/bolt.l2d.json'));
bolt.position.set(400, 600);
app.stage.addChild(bolt);

bolt.state.setAnimation(0, 'idle', true);        // track 0: base motion
bolt.state.setAnimation(1, 'blink', false);      // track 1: layered on top
bolt.state.addAnimation(0, 'cheer', false, 2);   // queued, starts after 2 s
bolt.state.addListener({
  event: (_entry, ev) => ev.name === 'land' && playSound('thud'),
  complete: (entry) => console.log(entry.animation.name, 'done'),
});
```

In the Stake web SDK (pixi-svelte), `Llm2dProvider`, `Llm2dTrack` and `Llm2dBone` take the place of the
Spine components; see [`docs/stake.md`](docs/stake.md).

![Reel demo](docs/images/reel-demo.png)

## Repository layout

| Path | Contents |
|---|---|
| [`packages/core`](packages/core) | Format types, validator, skeleton (world transforms, IK, skinning), animation state. No DOM |
| [`packages/pixi`](packages/pixi) | `Llm2dActor` for PixiJS 8 and the asset loader |
| [`packages/svelte`](packages/svelte) | pixi-svelte components for Stake Engine games |
| [`packages/rig`](packages/rig) | PSD reader, auto rigging, flat-picture segmentation and splitting |
| [`packages/motion`](packages/motion) | Motion presets |
| [`packages/preview`](packages/preview) | Headless renders: inspect images, contact sheets, bend sheets |
| [`packages/export`](packages/export) | Atlas packing and game export |
| [`packages/mcp`](packages/mcp) | The MCP server for Claude |
| [`apps/editor`](apps/editor), [`apps/viewer`](apps/viewer), [`apps/reel-demo`](apps/reel-demo) | Timeline editor, viewer, 5x3 reel demo |
| [`samples`](samples) | Original sample art, rigs and animations (robot, gem, fox, coin, flattened fox) |
| [`examples/stake-lines`](examples/stake-lines) | Patch for the Stake web-sdk `lines` game |

Documentation (Korean): [format](docs/format.md), [rigging](docs/rigging.md),
[splitting flat pictures](docs/split.md), [MCP](docs/mcp.md), [editor](docs/editor.md),
[Stake integration](docs/stake.md).

## Status

LLM2D is young: the format is at version 0.1 and may still change. Not supported yet:

- Draw-order animation (slot order is fixed).
- Deform keys (FFD), path and transform constraints; bending is done with bones and weights, and the
  only constraint is IK. Clipping is supported.
- Skins (one skeleton with several art sets).
- Editing the rig in the editor (the editor edits animations; the rig comes from `rig.json`).
- Splitting a single picture guesses what was hidden from the surrounding colours; patterns are not
  redrawn.

## Contributing

Issues and pull requests are welcome, in English or Korean. See [`CONTRIBUTING.md`](CONTRIBUTING.md)
for setup and checks, and [`CLAUDE.md`](CLAUDE.md) for the layout and conventions. Most of the code
was written with Claude Code; every change goes through the tests, type checks and a look at the
rendered result.

## License

[MIT](LICENSE)
