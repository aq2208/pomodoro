# Pomodoro PWA Skeleton Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the buildable, testable project skeleton for the Pomodoro PWA described in `SPEC.md` §2 and §12 — folder layout, package manager, build tooling, base config files, and empty/stub architecture modules — with no feature logic implemented yet.

**Architecture:** Vite + React + TypeScript app, PWA-enabled via `vite-plugin-pwa`, with `src/` split into the independently-testable modules named in SPEC.md §12 (`timer`, `store`, `stats`, `audio`, `alerts`, `wakelock`) plus a thin `routes/` layer for the three views (Timer, Stats, Settings). No IndexedDB, timer, audio, or alert logic is implemented in this plan — only typed stubs with the shapes SPEC.md §12 requires, so later feature work has a stable place to land.

**Tech Stack:** React 19, Vite, TypeScript (strict), react-router-dom (client-side routing per SPEC.md §2), vite-plugin-pwa, Vitest + React Testing Library, ESLint (flat config) + Prettier, pnpm.

## Global Constraints

- Package manager: **pnpm** (user choice).
- 100% local-first: no backend/server code, no network calls, no accounts (SPEC.md §2, §11).
- Client-side routing across exactly three views: Timer (home/`/`), Stats (`/stats`), Settings (`/settings`) (SPEC.md §2).
- `TimerEngine` must be a pure state machine — no persistence, no UI/React imports — independently unit-testable (SPEC.md §12).
- `store` must be split into two tiers: settings (always-on) and tracking data (tasks + session history, gated by a tracking toggle), and owns export/import serialization (SPEC.md §5, §12).
- `stats` must be pure functions deriving heatmap/streaks/goal progress/per-task aggregates from a session history log — no side effects (SPEC.md §8, §12).
- `AudioController`, `AlertController`, `WakeLockController` are separate controller modules, not embedded in components (SPEC.md §12).
- React components stay thin consumers; state-machine and persistence logic must live outside components so they're unit-testable in isolation (SPEC.md §12).
- No comments in stub files beyond what's necessary — most stub files need none.
- TypeScript is pinned to the latest 6.x line (not 7.x) because `typescript-eslint` doesn't support TS 7 yet — installing `typescript` unpinned pulls 7.x and breaks `pnpm lint`.

---

### Task 1: Initialize pnpm project and TypeScript/Vite base config

**Files:**

- Create: `package.json`
- Create: `tsconfig.json`
- Create: `tsconfig.app.json`
- Create: `tsconfig.node.json`
- Create: `vite.config.ts`
- Create: `index.html`
- Create: `src/main.tsx`
- Create: `src/App.tsx`
- Create: `src/vite-env.d.ts`
- Modify: `.gitignore`

**Interfaces:**

- Produces: a `dev`/`build`/`preview` scriptable Vite+React+TS app rendering `<App />` into `#root`, which every later task builds on top of.

- [ ] **Step 1: Init pnpm and install core dependencies**

```bash
pnpm init
pnpm add react react-dom react-router-dom
pnpm add -D typescript vite @vitejs/plugin-react @types/react @types/react-dom
```

- [ ] **Step 2: Write `tsconfig.json` (project references root)**

```json
{
  "files": [],
  "references": [{ "path": "./tsconfig.app.json" }, { "path": "./tsconfig.node.json" }]
}
```

- [ ] **Step 3: Write `tsconfig.app.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "Bundler",
    "allowImportingTsExtensions": true,
    "isolatedModules": true,
    "moduleDetection": "force",
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "noUncheckedSideEffectImports": true
  },
  "include": ["src"]
}
```

- [ ] **Step 4: Write `tsconfig.node.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2023"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "Bundler",
    "allowImportingTsExtensions": true,
    "isolatedModules": true,
    "moduleDetection": "force",
    "noEmit": true,
    "strict": true
  },
  "include": ["vite.config.ts", "vitest.config.ts"]
}
```

- [ ] **Step 5: Write `vite.config.ts`**

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
});
```

(PWA plugin is added in Task 2; test config is added in Task 4 via a separate `vitest.config.ts` to keep this file focused.)

- [ ] **Step 6: Write `index.html`**

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#1c1c1e" />
    <title>Pomodoro</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 7: Write `src/vite-env.d.ts`**

```ts
/// <reference types="vite/client" />
```

- [ ] **Step 8: Write `src/App.tsx`**

```tsx
export default function App() {
  return <div>Pomodoro</div>;
}
```

- [ ] **Step 9: Write `src/main.tsx`**

```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
```

- [ ] **Step 10: Add `package.json` scripts**

Edit `package.json` to include:

```json
{
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview"
  }
}
```

- [ ] **Step 11: Update `.gitignore`**

Append (if not already present):

```
node_modules
dist
dist-ssr
*.local
.DS_Store
```

- [ ] **Step 12: Verify dev server boots**

Run: `pnpm dev -- --port 5173` then `curl -sf http://localhost:5173/ | grep -q '<div id="root">' && echo OK`, then stop the dev server.
Expected: prints `OK`.

- [ ] **Step 13: Verify production build succeeds**

Run: `pnpm build`
Expected: exits 0, creates `dist/index.html`.

---

### Task 2: PWA plugin, manifest, and installability

**Files:**

- Modify: `vite.config.ts`
- Create: `public/icons/icon.svg`
- Modify: `package.json` (devDependency)

**Interfaces:**

- Consumes: `vite.config.ts` from Task 1.
- Produces: a `manifest.webmanifest` and service worker emitted at build time (SPEC.md §2 — "installable PWA (manifest + service worker via `vite-plugin-pwa`)").

- [ ] **Step 1: Install vite-plugin-pwa**

```bash
pnpm add -D vite-plugin-pwa
```

- [ ] **Step 2: Create a placeholder maskable icon**

```bash
mkdir -p public/icons
```

Write `public/icons/icon.svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="96" fill="#e05d44"/>
  <circle cx="256" cy="256" r="160" fill="#fff8f0"/>
  <rect x="240" y="120" width="32" height="150" rx="16" fill="#e05d44"/>
</svg>
```

- [ ] **Step 3: Wire up `VitePWA` in `vite.config.ts`**

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon.svg'],
      manifest: {
        name: 'Pomodoro',
        short_name: 'Pomodoro',
        description: 'A calm, minimal Pomodoro timer.',
        theme_color: '#1c1c1e',
        background_color: '#1c1c1e',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/icons/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
    }),
  ],
});
```

- [ ] **Step 4: Verify build emits PWA assets**

Run: `pnpm build && ls dist | grep -E 'manifest.webmanifest|sw.js'`
Expected: both `manifest.webmanifest` and a service worker file (e.g. `sw.js`) are listed.

---

### Task 3: Folder layout for architecture modules (stubs only)

**Files:**

- Create: `src/timer/TimerEngine.ts`
- Create: `src/store/db.ts`
- Create: `src/store/settingsStore.ts`
- Create: `src/store/trackingStore.ts`
- Create: `src/stats/stats.ts`
- Create: `src/audio/AudioController.ts`
- Create: `src/alerts/AlertController.ts`
- Create: `src/wakelock/WakeLockController.ts`
- Create: `src/types/index.ts`

**Interfaces:**

- Produces: the module boundaries named in SPEC.md §12, each exporting a typed but unimplemented shape, for later feature-development plans to fill in. No module imports React or any other module in this task — they are leaf stubs.

- [ ] **Step 1: Write shared domain types in `src/types/index.ts`**

```ts
export type Phase = 'idle' | 'work' | 'shortBreak' | 'longBreak';

export interface TimerSettings {
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakCadence: number;
  autoStartBreaks: boolean;
  autoStartWork: boolean;
}

export interface Task {
  id: string;
  name: string;
  archived: boolean;
}

export interface SessionRecord {
  id: string;
  taskId: string | null;
  phase: 'work';
  completedAt: string;
  durationMinutes: number;
}
```

- [ ] **Step 2: Write `src/timer/TimerEngine.ts` stub**

```ts
import type { Phase, TimerSettings } from '../types';

export interface TimerEngineState {
  phase: Phase;
  targetEndTimestamp: number | null;
  completedWorkSessionsInCycle: number;
}

export class TimerEngine {
  constructor(readonly settings: TimerSettings) {}

  getState(): TimerEngineState {
    throw new Error('Not implemented');
  }
}
```

- [ ] **Step 3: Write `src/store/db.ts` stub**

```ts
export const DB_NAME = 'pomodoro';
export const DB_VERSION = 1;

export function openDatabase(): Promise<IDBDatabase> {
  throw new Error('Not implemented');
}
```

- [ ] **Step 4: Write `src/store/settingsStore.ts` stub**

```ts
import type { TimerSettings } from '../types';

export function loadSettings(): Promise<TimerSettings> {
  throw new Error('Not implemented');
}

export function saveSettings(_settings: TimerSettings): Promise<void> {
  throw new Error('Not implemented');
}
```

- [ ] **Step 5: Write `src/store/trackingStore.ts` stub**

```ts
import type { SessionRecord, Task } from '../types';

export function loadTasks(): Promise<Task[]> {
  throw new Error('Not implemented');
}

export function loadSessionHistory(): Promise<SessionRecord[]> {
  throw new Error('Not implemented');
}
```

- [ ] **Step 6: Write `src/stats/stats.ts` stub**

```ts
import type { SessionRecord } from '../types';

export interface HeatmapDay {
  date: string;
  litSessionCount: number;
}

export function computeHeatmap(_history: SessionRecord[]): HeatmapDay[] {
  throw new Error('Not implemented');
}

export function computeStreak(_history: SessionRecord[]): {
  current: number;
  longest: number;
} {
  throw new Error('Not implemented');
}
```

- [ ] **Step 7: Write `src/audio/AudioController.ts` stub**

```ts
export type AmbientSound =
  'rain' | 'coffeeShop' | 'forest' | 'whiteNoise' | 'brownNoise' | 'ocean' | 'fireplace';

export class AudioController {
  setSound(_sound: AmbientSound | null): void {
    throw new Error('Not implemented');
  }

  setVolume(_volume: number): void {
    throw new Error('Not implemented');
  }
}
```

- [ ] **Step 8: Write `src/alerts/AlertController.ts` stub**

```ts
import type { Phase } from '../types';

export class AlertController {
  onPhaseTransition(_nextPhase: Phase): void {
    throw new Error('Not implemented');
  }
}
```

- [ ] **Step 9: Write `src/wakelock/WakeLockController.ts` stub**

```ts
export class WakeLockController {
  acquire(): Promise<void> {
    throw new Error('Not implemented');
  }

  release(): Promise<void> {
    throw new Error('Not implemented');
  }
}
```

- [ ] **Step 10: Verify typecheck passes**

Run: `pnpm exec tsc -b`
Expected: exits 0 with no type errors.

---

### Task 4: Vitest setup with a real passing test against `TimerEngine`

**Files:**

- Create: `vitest.config.ts`
- Create: `src/timer/TimerEngine.test.ts`
- Modify: `package.json` (devDependencies, scripts)

**Interfaces:**

- Consumes: `TimerEngine` from Task 3 (`src/timer/TimerEngine.ts`).
- Produces: a working `pnpm test` command later plans rely on for TDD (SPEC.md §12 — "independently testable").

- [ ] **Step 1: Install Vitest and jsdom**

```bash
pnpm add -D vitest jsdom @testing-library/react @testing-library/jest-dom
```

- [ ] **Step 2: Write `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: false,
  },
});
```

(Import `defineConfig` from `vitest/config`, not `vite` — the plain `vite` export doesn't type-check the `test` key.)

- [ ] **Step 3: Write the failing test**

Write `src/timer/TimerEngine.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { TimerEngine } from './TimerEngine';

describe('TimerEngine', () => {
  it('starts idle with the configured work duration available', () => {
    const engine = new TimerEngine({
      workMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      longBreakCadence: 4,
      autoStartBreaks: true,
      autoStartWork: false,
    });

    const state = engine.getState();

    expect(state.phase).toBe('idle');
    expect(state.targetEndTimestamp).toBeNull();
    expect(state.completedWorkSessionsInCycle).toBe(0);
  });
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `pnpm exec vitest run src/timer/TimerEngine.test.ts`
Expected: FAIL — `getState` throws `Not implemented`.

- [ ] **Step 5: Implement minimal `getState` to make the test pass**

Edit `src/timer/TimerEngine.ts`, replacing the `getState` body:

```ts
import type { Phase, TimerSettings } from '../types';

export interface TimerEngineState {
  phase: Phase;
  targetEndTimestamp: number | null;
  completedWorkSessionsInCycle: number;
}

export class TimerEngine {
  private state: TimerEngineState = {
    phase: 'idle',
    targetEndTimestamp: null,
    completedWorkSessionsInCycle: 0,
  };

  constructor(readonly settings: TimerSettings) {}

  getState(): TimerEngineState {
    return this.state;
  }
}
```

- [ ] **Step 6: Run test to verify it passes**

Run: `pnpm exec vitest run src/timer/TimerEngine.test.ts`
Expected: PASS (1 test).

- [ ] **Step 7: Add `test` scripts to `package.json`**

```json
{
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest"
  }
}
```

- [ ] **Step 8: Run full test suite**

Run: `pnpm test`
Expected: PASS, 1 test file, 1 test.

---

### Task 5: Client-side routing skeleton (Timer / Stats / Settings)

**Files:**

- Create: `src/routes/TimerView.tsx`
- Create: `src/routes/StatsView.tsx`
- Create: `src/routes/SettingsView.tsx`
- Modify: `src/App.tsx`

**Interfaces:**

- Consumes: `react-router-dom` (installed in Task 1).
- Produces: three routed views mounted at `/`, `/stats`, `/settings` (SPEC.md §2 — "Client-side routing between three views: Timer (home), Stats, Settings").

- [ ] **Step 1: Write `src/routes/TimerView.tsx`**

```tsx
export default function TimerView() {
  return <h1>Timer</h1>;
}
```

- [ ] **Step 2: Write `src/routes/StatsView.tsx`**

```tsx
export default function StatsView() {
  return <h1>Stats</h1>;
}
```

- [ ] **Step 3: Write `src/routes/SettingsView.tsx`**

```tsx
export default function SettingsView() {
  return <h1>Settings</h1>;
}
```

- [ ] **Step 4: Wire routes into `src/App.tsx`**

```tsx
import { NavLink, Route, Routes } from 'react-router-dom';
import TimerView from './routes/TimerView';
import StatsView from './routes/StatsView';
import SettingsView from './routes/SettingsView';

export default function App() {
  return (
    <>
      <nav>
        <NavLink to="/">Timer</NavLink>
        <NavLink to="/stats">Stats</NavLink>
        <NavLink to="/settings">Settings</NavLink>
      </nav>
      <Routes>
        <Route path="/" element={<TimerView />} />
        <Route path="/stats" element={<StatsView />} />
        <Route path="/settings" element={<SettingsView />} />
      </Routes>
    </>
  );
}
```

- [ ] **Step 5: Wrap `main.tsx` in `BrowserRouter`**

Edit `src/main.tsx`:

```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
```

- [ ] **Step 6: Write a routing smoke test**

Write `src/App.test.tsx`:

```tsx
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';

describe('App routing', () => {
  it('renders the Timer view at /', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Timer' })).toBeInTheDocument();
  });

  it('renders the Stats view at /stats', () => {
    render(
      <MemoryRouter initialEntries={['/stats']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Stats' })).toBeInTheDocument();
  });

  it('renders the Settings view at /settings', () => {
    render(
      <MemoryRouter initialEntries={['/settings']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
  });
});
```

- [ ] **Step 7: Add jest-dom matchers to the test environment**

Write `src/test-setup.ts`:

```ts
import '@testing-library/jest-dom/vitest';
```

Edit `vitest.config.ts` to reference it:

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./src/test-setup.ts'],
  },
});
```

- [ ] **Step 8: Run full test suite**

Run: `pnpm test`
Expected: PASS, 2 test files, 4 tests total.

---

### Task 6: ESLint + Prettier

**Files:**

- Create: `eslint.config.js`
- Create: `.prettierrc.json`
- Create: `.prettierignore`
- Modify: `package.json` (devDependencies, scripts)

**Interfaces:**

- Consumes: nothing from earlier tasks (operates on the whole `src/` tree written so far).
- Produces: `pnpm lint` and `pnpm format` commands.

- [ ] **Step 1: Install ESLint, Prettier, and plugins**

```bash
pnpm add -D eslint @eslint/js typescript-eslint eslint-plugin-react-hooks eslint-plugin-react-refresh eslint-config-prettier prettier globals
```

- [ ] **Step 2: Write `eslint.config.js`**

```js
import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  { ignores: ['dist', 'dev-dist'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  prettier,
);
```

(The `argsIgnorePattern` is required because the stub modules from Task 3 use `_`-prefixed unused parameters, which `tsc`'s `noUnusedParameters` ignores by convention but `@typescript-eslint/no-unused-vars` does not by default.)

- [ ] **Step 3: Write `.prettierrc.json`**

```json
{
  "semi": true,
  "singleQuote": true,
  "trailingComma": "all",
  "printWidth": 100
}
```

- [ ] **Step 4: Write `.prettierignore`**

```
dist
dev-dist
pnpm-lock.yaml
```

- [ ] **Step 5: Add `lint`/`format` scripts to `package.json`**

```json
{
  "scripts": {
    "lint": "eslint .",
    "format": "prettier --write ."
  }
}
```

- [ ] **Step 6: Format the codebase once**

Run: `pnpm format`
Expected: exits 0.

- [ ] **Step 7: Run lint and verify it's clean**

Run: `pnpm lint`
Expected: exits 0, no errors.

---

### Task 7: Full verification pass

**Files:** none (verification only).

- [ ] **Step 1: Typecheck**

Run: `pnpm exec tsc -b`
Expected: exits 0.

- [ ] **Step 2: Lint**

Run: `pnpm lint`
Expected: exits 0.

- [ ] **Step 3: Tests**

Run: `pnpm test`
Expected: PASS, all test files green.

- [ ] **Step 4: Build**

Run: `pnpm build`
Expected: exits 0, `dist/` contains `index.html`, `manifest.webmanifest`, and a service worker file.

- [ ] **Step 5: Dev server smoke check**

Run: `pnpm dev -- --port 5173 &`, wait for it to bind, `curl -sf http://localhost:5173/ | grep -q root && echo OK`, then kill the dev server process.
Expected: prints `OK`.

---

## Notes for the next plan

This plan intentionally stops at stubs. Follow-up plans (one per SPEC.md §12 module) should replace each `throw new Error('Not implemented')` with real logic under TDD: `TimerEngine` first (no dependencies), then `store` (IndexedDB tiers + export/import), then `stats`, `AudioController`, `AlertController`, `WakeLockController`, and finally the React views that consume them.
