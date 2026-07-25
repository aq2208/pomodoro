# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A calm, minimal Pomodoro timer built as an installable PWA. Full requirements live in `SPEC.md` — read it before implementing any feature; it is the source of truth for behavior (timer/cycle rules, session integrity rules, data model, alerts, audio, etc.), not this file.

The project is currently at the **skeleton stage**: build tooling, folder layout, and typed module stubs are in place, but no feature logic is implemented yet (every stub method does `throw new Error('Not implemented')`). See `docs/superpowers/plans/2026-07-25-project-skeleton.md` for how the skeleton was built and its "Notes for the next plan" section for suggested implementation order.

## Commands

Package manager is **pnpm** — use it, not npm/yarn.

```bash
pnpm dev              # start dev server
pnpm build             # tsc -b type-check, then vite build
pnpm preview           # preview the production build
pnpm test              # run all tests once (vitest run)
pnpm test:watch        # vitest in watch mode
pnpm lint              # eslint .
pnpm format            # prettier --write .
```

Run a single test file: `pnpm exec vitest run src/timer/TimerEngine.test.ts`
Run a single test by name: `pnpm exec vitest run -t "starts idle"`
Type-check without building: `pnpm exec tsc -b`

## Toolchain constraints

- **TypeScript is pinned to the latest 6.x line, not 7.x.** `typescript-eslint` doesn't yet support TS 7's native compiler; installing `typescript` unpinned pulls 7.x and breaks `pnpm lint` with "typescript-eslint does not support TS 7.0". Keep the `typescript` devDependency on `^6.x` until typescript-eslint adds support.
- `vitest.config.ts` must import `defineConfig` from `vitest/config`, not `vite` — importing from `vite` type-checks fine at first glance but fails `tsc -b` because the plain Vite `UserConfig` type doesn't know about the `test` key.
- ESLint's `@typescript-eslint/no-unused-vars` is configured with `argsIgnorePattern: '^_'` so intentionally-unused stub parameters (e.g. `_settings`) don't fail lint. `tsc`'s `noUnusedParameters` already ignores `_`-prefixed params by convention, but the ESLint rule needed the same exception configured explicitly.

## Architecture

React + Vite + TypeScript, PWA-enabled via `vite-plugin-pwa` (manifest + service worker, configured in `vite.config.ts`). **100% local-first**: no backend, no accounts, no network calls — all persistence is client-side IndexedDB. Client-side routing (`react-router-dom`) across exactly three views: Timer (`/`, home), Stats (`/stats`), Settings (`/settings`) — see `src/routes/`.

`src/` is organized by architectural responsibility (per SPEC.md §12), not by feature or by technical layer. Each module below is meant to be independently unit-testable and free of dependencies on the others unless noted:

- **`src/timer/TimerEngine.ts`** — the state machine (idle → work → break → work → …). Must stay a *pure* state machine: timestamp-driven (countdown derived from a wall-clock target-end timestamp, not a decrementing tick counter, so it survives throttled background tabs), no persistence, no React/UI imports. Emits phase-complete events for other modules to react to.
- **`src/store/`** — IndexedDB persistence, split into two independent tiers per SPEC.md §5:
  - `settingsStore.ts` — Tier A, always persisted regardless of tracking (durations, cadence, auto-start prefs, theme, audio choice, wake lock pref, the tracking toggle itself).
  - `trackingStore.ts` — Tier B, tasks + session history, only written while the "Enable session tracking" toggle is on. Turning tracking off pauses writes but must not delete existing Tier B data.
  - `db.ts` — the underlying IndexedDB wrapper both stores build on.
  - This module also owns export/import JSON serialization of all local data (SPEC.md §10).
- **`src/stats/stats.ts`** — pure functions deriving heatmap, streaks, daily-goal progress, and per-task aggregates from the session history log. No side effects, no IO — takes history data in, returns derived data out.
- **`src/audio/AudioController.ts`** — manages the single active ambient sound (only one plays at a time), auto-pauses on break start and resumes on work start, single volume control.
- **`src/alerts/AlertController.ts`** — chime + tab-title flash + on-screen banner on phase transitions.
- **`src/wakelock/WakeLockController.ts`** — thin wrapper around the Wake Lock API, tied to phase state and the settings toggle (default on during work sessions, released during breaks/idle).
- **`src/routes/`** — the three top-level views. Keep these as thin consumers of the modules above; state-machine and persistence logic must stay out of components so it can be unit-tested in isolation from React.
- **`src/types/index.ts`** — shared domain types (`Phase`, `TimerSettings`, `Task`, `SessionRecord`) consumed across the modules above.

### Rules that constrain implementation (from SPEC.md — verify against the spec before relying on this summary)

- A work session only counts (and is written to history) if the timer reaches zero without being skipped or reset. No in-progress timer state is persisted — a refresh/reload during a running phase discards that phase and returns to idle.
- Work session end auto-starts the next break; break end stops and waits for the user to press Start.
- Long break replaces the short break every N completed work sessions (N configurable, default 4).
