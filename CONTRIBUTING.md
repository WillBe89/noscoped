# Contributing to NoScoped

Thanks for your interest! NoScoped is a small, focused wrapper — contributions that keep it simple, safe, and useful are very welcome.

## Ground rules

- **Self-audit ethos first.** NoScoped is a defensive tool. Features that make it easier to target *other* people (mass enumeration, contact scraping, de-anonymisation, evasion of rate limits/bot-detection) will not be accepted. See [DISCLAIMER.md](DISCLAIMER.md).
- **Credit upstream.** Any new wrapped tool must be attributed in the README credits table, `docs/TOOLS.md`, and the in-app ABOUT tab, with its correct author and license.
- **No telemetry.** NoScoped never phones home. Keep it that way.

## Dev setup

```bash
./scripts/setup.sh
npm install
npm run build      # compile TypeScript -> dist/
npm start          # build + launch
```

Source layout:

- `src/main.ts` — Electron main process: config/vault, tool spawning, IPC handlers.
- `src/preload.ts` — the `window.noscoped` bridge (contextIsolation on).
- `src/renderer.ts` — UI logic: type detection, routing, rendering, advice.
- `public/` — HTML/CSS.
- `scripts/setup.sh` — installs the wrapped tools into `./tools/`.

## Adding a tool

1. Add it to `scripts/setup.sh` (own venv under `./tools/`).
2. Add a path to `NoScopedConfig` + `resolveToolDefaults()` in `main.ts`.
3. Add an IPC handler that spawns it with `toolEnv(bin)` and parses its output.
4. Expose it in `preload.ts`.
5. Wire it into the relevant route in `renderer.ts` (`ROUTES` + the matching `search*` function).
6. Add credits + a tooltip describing its limitations.

## Pull requests

Keep PRs focused and describe the user-facing change. If it touches how data is collected or stored, explain the privacy/security implications.
