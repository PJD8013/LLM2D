# Contributing to LLM2D

Thanks for taking the time to contribute. Issues and pull requests are welcome in English or Korean.

## Set up

You need Node.js 22.18 or later and pnpm (the version in `package.json` → `packageManager`).

```bash
pnpm install
```

```bash
pnpm exec playwright install chromium
```

There is no build step: TypeScript runs directly (Node type stripping, Vite, Vitest).

## Before you open a pull request

Run the same checks as CI:

```bash
pnpm test && pnpm typecheck && pnpm validate
```

- **Samples are generated.** If you change sample sources (`samples/*/build.ts`, `art.ts`, `rig.json`,
  `split.json`, animations), run `pnpm samples` and commit the regenerated files. CI fails when they
  are out of date. Never edit the generated `.l2d.json` or PNG files by hand.
- **Look at visual changes.** Render the result and look at it, for example
  `pnpm render --file kit/kit.l2d.json --anim cheer --frames 8` or `pnpm render --file kit/kit.l2d.json --bend`.
- **Add a test** that fails without your change when you fix a bug.

[`CLAUDE.md`](CLAUDE.md) lists the layout of the repository and what to check for each area (rigging,
splitting, the editor, the MCP server).

## Conventions

- Import with explicit `.ts` extensions, use `import type` for types, and avoid enums, namespaces and
  constructor parameter properties (`erasableSyntaxOnly`).
- Coordinates: y points down, angles are in degrees, positive rotation is clockwise. Bone animation
  values are relative to the setup pose.
- Keep the runtime API shaped like spine-ts, and stay compatible with the versions the Stake web SDK
  pins (PixiJS 8.8.1, Svelte 5.20.5, Vite 6.2).
- Keep `docs/format.md` in sync with `packages/core/src/format.ts`.
- The guides in `docs/` are written in Korean. `README.md` (English) and `README.ko.md` (Korean) say
  the same thing; update both.

## Reporting a bug

Please include what you ran and what you expected, and attach what reproduces it: the `.l2d.json`, or
the art with its `rig.json` / `split.json`. A rendered frame or bend sheet helps a lot.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
