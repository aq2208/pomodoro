# Timer View (v1 Core Timer Experience) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

## Context

The skeleton, `TimerEngine`, and `store` plans are all done. `TimerEngine` (`src/timer/TimerEngine.ts`) is a pure, timestamp-driven state machine with an `on()` pub/sub API; `settingsStore` (`src/store/settingsStore.ts`) persists `AppSettings` (Tier A) to IndexedDB. Nothing yet turns `TimerEngine`'s event stream into visible UI, sound, tab-title flashing, or a kept-awake screen, and nothing yet keeps a `TimerEngine` instance alive across route changes.

The user wants to ship the core product as soon as possible. Tracking (tasks, session history, stats, goals) is optional and off by default per SPEC.md §1/§5, so the fastest path to a genuinely usable, demoable app is the core timer loop — with default settings only, no Settings UI yet (that's an immediate follow-up plan) and no Tier B tracking writes (deferred entirely). This plan closes that gap end-to-end: press Start → watch a real countdown → get a chime/flashing-title/banner when a phase completes → auto-start into a break → manually restart work after a break ends — all using `DEFAULT_SETTINGS`.

`AlertController` and `WakeLockController` are the only two SPEC §12 modules that touch `document`/`navigator` DOM APIs directly (`TimerEngine` and `store` are deliberately pure/IO-isolated) — that's expected, and is why their tests stub globals (`AudioContext`, `navigator.wakeLock`, `document.title`/`visibilitychange`) rather than avoiding DOM entirely.

## Resolved design decisions

- **Alert firing condition:** the orchestration hook calls `alertController.onPhaseTransition(event.nextPhase)` only when `event.reason === 'complete'`. SPEC §3: "On reaching zero, the app fires the phase-complete alert" — alerts are tied to *natural* completion, not to the user's own `start()`/`skip()` actions (the user already sees immediate UI feedback for their own clicks). `AlertController.onPhaseTransition`'s signature is unchanged (`(nextPhase: Phase): void`); the reason-filtering lives entirely in the hook.
- **Message mapping** (derived from SPEC §3's auto-start asymmetry): `shortBreak`/`longBreak` → `'Break time!'` (a work session just auto-started a break — informational); `idle` → `'Back to work!'` (a break just ended and the app is waiting for the user to manually press Start — the call-to-action case). `work` is handled in the same `switch` for TypeScript exhaustiveness (mapped alongside `idle`) but is unreachable in practice, since `TimerEngine` only ever enters `work` via `start()` (`reason: 'start'`), which the hook never forwards to `AlertController`.
- **Chime implementation:** synthesized via the Web Audio API (`AudioContext` + `OscillatorNode` + `GainNode`), no bundled audio asset — confirmed with the user. Wrapped in `try { ... } catch { return; }` so a missing/throwing `AudioContext` (jsdom, unsupported browsers, autoplay-policy exceptions) never crashes the app.
- **Title flash / banner constants:** `TITLE_FLASH_INTERVAL_MS = 1000`, `BANNER_DISMISS_MS = 5000`, plain module-level constants in `AlertController.ts`. SPEC gives no numbers; both are trivially tunable later.
- **Tick interval rate:** `TICK_INTERVAL_MS = 250`. At 1000ms, a naturally-completed phase could sit undetected for up to 999ms before the alert/auto-start fires — noticeable. At 250ms the worst case is 249ms — imperceptible, and negligible overhead for a single active timer.
- **Hook/Provider split:** `useTimerSession` (a plain hook, no Context involvement) is where all the real complexity and risk lives — constructing `TimerEngine`/`AlertController`/`WakeLockController`, wiring `settingsStore`, alert-reason filtering, wake-lock gating, the tick interval, cleanup — and gets a heavyweight test setup (`renderHook`, fake timers, real `fake-indexeddb`, prototype spies). `TimerProvider`/`useTimerContext` is comparatively trivial React plumbing (`createContext`, a provider that calls the hook once, a consumer that throws outside the provider) with correspondingly lightweight tests. Splitting keeps the hook's tests from routing every assertion through a `<TimerProvider>` wrapper, and keeps the provider's tests from being diluted with engine-timing assertions.
- **Testing the hook's async settings-load:** `useTimerSession`'s settings load goes through real `fake-indexeddb`, which schedules its internal callbacks via `setImmediate`. Vitest's default `vi.useFakeTimers()` configuration fakes `setImmediate` too (its default `toFake` list is "every timer present in the environment except `nextTick` and `queueMicrotask`" — confirmed by reading the installed `vitest` package source), so mixing active fake timers with an in-flight `loadSettings()` call is fragile and not something to build a test pattern on. This plan's hook tests sidestep the question entirely: every test calls a shared `renderLoadedSession()` helper that awaits settings loading under ordinary real timers — exactly the pattern already proven in every `store` test in this codebase — and only calls `vi.useFakeTimers()` **afterward**, for the handful of tests that need to advance time to exercise the tick interval or a natural phase completion. No test ever has fake timers active while `loadSettings()` is still in flight.
- **Task ordering — provider before consumer:** the global `AlertBanner` + `TimerProvider` wiring into `App.tsx` is built **before** `TimerView` is changed to consume `useTimerContext()`. If built in the opposite order, the commit that makes `TimerView` call `useTimerContext()` would leave `src/App.test.tsx`'s pre-existing route tests failing (`TimerView` would throw "must be used within a TimerProvider" since `App.tsx` doesn't provide one yet) — a real regression window between two commits that `pnpm test` would catch. Building the provider wiring first means `TimerView` stays a harmless `<h1>Timer</h1>` stub under an *already-present* `TimerProvider` until the task that changes it, so `pnpm test` stays green after every single commit in this plan.
- **`formatDuration` scope:** clamps negative remaining time to `00:00`; rounds partial seconds to the nearest whole second; does not roll minutes into an hours component (SPEC's timer is realistically well under 100 minutes; `90:00`, not `1:30:00`, is in scope).
- **Cycle dots:** `completedWorkSessionsInCycle` only ever ranges `0..longBreakCadence` in `TimerEngine`'s real behavior (it resets to 0 exactly when a long break completes), so cycle dots render as a plain `index < completedWorkSessionsInCycle` comparison over `longBreakCadence` dots — no modulo needed.
- **No visual/CSS design work in this plan.** `TimerView` uses semantic HTML only (`<h1>`, `<p>`, `<ul>/<li>`, `<button>`) with `aria-label`s for testability. SPEC §10's "minimal and calm" visual design is a separate, later concern.

## Global Constraints

- No new runtime dependency — `AudioContext` and `navigator.wakeLock` types are already present in TypeScript's bundled `lib.dom.d.ts`; both APIs are browser built-ins.
- No Settings UI, no `saveSettings()` calls, no writes to Tier B (`trackingStore`) anywhere in this plan. `AppSettings.trackingEnabled` is read only (via `loadSettings()`), never acted on.
- Every new test file that touches IndexedDB resets it in `beforeEach`: `globalThis.indexedDB = new IDBFactory();` (matching `src/store/settingsStore.test.ts`).
- `vitest.config.ts` has `test.globals: false` — every test file explicitly imports `describe`/`it`/`expect`/`vi`/etc. from `'vitest'`.
- No comments in implementation code beyond what's necessary, matching the existing codebase's style.
- `src/timer/TimerEngine.ts` is not modified by this plan — everything here is a consumer of its existing public API.
- New files live under the existing per-responsibility folders: `src/alerts/`, `src/wakelock/`, `src/timer/` (the new hook + provider — timer-domain orchestration, not a new architectural layer), `src/routes/` (for `formatDuration` and the real `TimerView`).

---

### Task 1: `AlertController` — message mapping, banner pub/sub, auto-dismiss

**Files:**
- Modify: `src/alerts/AlertController.ts`
- Create: `src/alerts/AlertController.test.ts`

**Interfaces:**
- Consumes: `Phase` from `../types`.
- Produces: `AlertController.onPhaseTransition(nextPhase: Phase): void` (banner-only for now), `AlertController.on(handler: (message: string | null) => void): () => void`.

- [ ] **Step 1: Write failing tests**

Write `src/alerts/AlertController.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AlertController } from './AlertController';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('AlertController', () => {
  describe('banner', () => {
    it('emits "Break time!" immediately when a work session transitions to a short break', () => {
      const controller = new AlertController();
      const handler = vi.fn();
      controller.on(handler);
      controller.onPhaseTransition('shortBreak');
      expect(handler).toHaveBeenCalledWith('Break time!');
    });

    it('emits "Break time!" for a transition to a long break', () => {
      const controller = new AlertController();
      const handler = vi.fn();
      controller.on(handler);
      controller.onPhaseTransition('longBreak');
      expect(handler).toHaveBeenCalledWith('Break time!');
    });

    it('emits "Back to work!" when a break transitions back to idle', () => {
      const controller = new AlertController();
      const handler = vi.fn();
      controller.on(handler);
      controller.onPhaseTransition('idle');
      expect(handler).toHaveBeenCalledWith('Back to work!');
    });

    it('auto-dismisses the banner (emits null) after the dismiss timeout', () => {
      const controller = new AlertController();
      const handler = vi.fn();
      controller.on(handler);
      controller.onPhaseTransition('shortBreak');
      handler.mockClear();
      vi.advanceTimersByTime(5000);
      expect(handler).toHaveBeenCalledWith(null);
    });

    it('does not auto-dismiss before the timeout elapses', () => {
      const controller = new AlertController();
      const handler = vi.fn();
      controller.on(handler);
      controller.onPhaseTransition('shortBreak');
      handler.mockClear();
      vi.advanceTimersByTime(4999);
      expect(handler).not.toHaveBeenCalled();
    });

    it('on() returns an unsubscribe function that stops further notifications', () => {
      const controller = new AlertController();
      const handler = vi.fn();
      const unsubscribe = controller.on(handler);
      unsubscribe();
      controller.onPhaseTransition('shortBreak');
      expect(handler).not.toHaveBeenCalled();
    });

    it('restarts the dismiss timer if a new transition happens before the previous banner auto-dismissed', () => {
      const controller = new AlertController();
      const handler = vi.fn();
      controller.on(handler);
      controller.onPhaseTransition('shortBreak');
      vi.advanceTimersByTime(3000);
      controller.onPhaseTransition('idle');
      handler.mockClear();
      vi.advanceTimersByTime(3000);
      expect(handler).not.toHaveBeenCalled();
      vi.advanceTimersByTime(2000);
      expect(handler).toHaveBeenCalledWith(null);
    });
  });
});
```

- [ ] **Step 2: Run tests, verify failure**

Run: `pnpm exec vitest run src/alerts/AlertController.test.ts`
Expected: FAIL — `onPhaseTransition` throws `Not implemented`; `on` doesn't exist.

- [ ] **Step 3: Implement `AlertController.ts`**

Replace the file's contents:

```ts
import type { Phase } from '../types';

const BANNER_DISMISS_MS = 5000;

type BannerHandler = (message: string | null) => void;

function messageForPhase(nextPhase: Phase): string {
  switch (nextPhase) {
    case 'shortBreak':
    case 'longBreak':
      return 'Break time!';
    case 'idle':
    case 'work':
      return 'Back to work!';
  }
}

export class AlertController {
  private bannerListeners = new Set<BannerHandler>();
  private bannerDismissTimer: ReturnType<typeof setTimeout> | null = null;

  onPhaseTransition(nextPhase: Phase): void {
    const message = messageForPhase(nextPhase);
    this.showBanner(message);
  }

  on(handler: BannerHandler): () => void {
    this.bannerListeners.add(handler);
    return () => {
      this.bannerListeners.delete(handler);
    };
  }

  private showBanner(message: string): void {
    if (this.bannerDismissTimer !== null) {
      clearTimeout(this.bannerDismissTimer);
    }
    this.emitBanner(message);
    this.bannerDismissTimer = setTimeout(() => {
      this.bannerDismissTimer = null;
      this.emitBanner(null);
    }, BANNER_DISMISS_MS);
  }

  private emitBanner(message: string | null): void {
    for (const listener of this.bannerListeners) {
      listener(message);
    }
  }
}
```

- [ ] **Step 4: Run tests, verify pass**

Run: `pnpm exec vitest run src/alerts/AlertController.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add src/alerts/AlertController.ts src/alerts/AlertController.test.ts
git commit -m "AlertController: message mapping, banner pub/sub, auto-dismiss"
```

---

### Task 2: `AlertController` — tab-title flash + visibilitychange restore

**Files:**
- Modify: `src/alerts/AlertController.ts`
- Modify: `src/alerts/AlertController.test.ts`

**Interfaces:**
- Consumes: `messageForPhase`, `showBanner` from Task 1 (unchanged).
- Produces: title-flashing side effect wired into `onPhaseTransition`.

- [ ] **Step 1: Write failing tests**

Append inside `describe('AlertController', ...)`, after the `banner` block:

```ts
  describe('title flash', () => {
    beforeEach(() => {
      document.title = 'Pomodoro';
    });

    it('immediately sets the tab title to the alert message', () => {
      const controller = new AlertController();
      controller.onPhaseTransition('shortBreak');
      expect(document.title).toBe('Break time!');
    });

    it('alternates between the message and the original title on each flash interval', () => {
      const controller = new AlertController();
      controller.onPhaseTransition('shortBreak');
      vi.advanceTimersByTime(1000);
      expect(document.title).toBe('Pomodoro');
      vi.advanceTimersByTime(1000);
      expect(document.title).toBe('Break time!');
    });

    it('stops flashing and restores the original title when the tab becomes visible again', () => {
      const controller = new AlertController();
      controller.onPhaseTransition('shortBreak');
      vi.advanceTimersByTime(1000);
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      expect(document.title).toBe('Pomodoro');
      vi.advanceTimersByTime(2000);
      expect(document.title).toBe('Pomodoro');
    });

    it('keeps flashing through a visibilitychange event while the tab is still hidden', () => {
      const controller = new AlertController();
      controller.onPhaseTransition('shortBreak');
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      vi.advanceTimersByTime(1000);
      expect(document.title).toBe('Pomodoro');
      vi.advanceTimersByTime(1000);
      expect(document.title).toBe('Break time!');
    });

    it('clears the previous flash interval and listener when a new transition happens before the user returns', () => {
      const controller = new AlertController();
      controller.onPhaseTransition('shortBreak');
      controller.onPhaseTransition('idle');
      expect(document.title).toBe('Back to work!');
      vi.advanceTimersByTime(1000);
      expect(document.title).toBe('Pomodoro');
      vi.advanceTimersByTime(1000);
      expect(document.title).toBe('Back to work!');
    });
  });
```

- [ ] **Step 2: Run tests, verify failure**

Run: `pnpm exec vitest run src/alerts/AlertController.test.ts`
Expected: FAIL — `document.title` is never modified by `onPhaseTransition`.

- [ ] **Step 3: Implement title flashing**

Replace the file's contents:

```ts
import type { Phase } from '../types';

const BANNER_DISMISS_MS = 5000;
const TITLE_FLASH_INTERVAL_MS = 1000;

type BannerHandler = (message: string | null) => void;

function messageForPhase(nextPhase: Phase): string {
  switch (nextPhase) {
    case 'shortBreak':
    case 'longBreak':
      return 'Break time!';
    case 'idle':
    case 'work':
      return 'Back to work!';
  }
}

export class AlertController {
  private readonly originalTitle: string;
  private titleFlashTimer: ReturnType<typeof setInterval> | null = null;
  private visibilityHandler: (() => void) | null = null;
  private bannerListeners = new Set<BannerHandler>();
  private bannerDismissTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.originalTitle = document.title;
  }

  onPhaseTransition(nextPhase: Phase): void {
    const message = messageForPhase(nextPhase);
    this.startTitleFlash(message);
    this.showBanner(message);
  }

  on(handler: BannerHandler): () => void {
    this.bannerListeners.add(handler);
    return () => {
      this.bannerListeners.delete(handler);
    };
  }

  private startTitleFlash(message: string): void {
    this.stopTitleFlash();
    let showingMessage = true;
    document.title = message;
    this.titleFlashTimer = setInterval(() => {
      showingMessage = !showingMessage;
      document.title = showingMessage ? message : this.originalTitle;
    }, TITLE_FLASH_INTERVAL_MS);
    this.visibilityHandler = () => {
      if (document.visibilityState === 'visible') {
        this.stopTitleFlash();
      }
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  private stopTitleFlash(): void {
    if (this.titleFlashTimer !== null) {
      clearInterval(this.titleFlashTimer);
      this.titleFlashTimer = null;
    }
    if (this.visibilityHandler !== null) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    document.title = this.originalTitle;
  }

  private showBanner(message: string): void {
    if (this.bannerDismissTimer !== null) {
      clearTimeout(this.bannerDismissTimer);
    }
    this.emitBanner(message);
    this.bannerDismissTimer = setTimeout(() => {
      this.bannerDismissTimer = null;
      this.emitBanner(null);
    }, BANNER_DISMISS_MS);
  }

  private emitBanner(message: string | null): void {
    for (const listener of this.bannerListeners) {
      listener(message);
    }
  }
}
```

- [ ] **Step 4: Run tests, verify pass**

Run: `pnpm exec vitest run src/alerts/AlertController.test.ts`
Expected: PASS (12 tests).

- [ ] **Step 5: Commit**

```bash
git add src/alerts/AlertController.ts src/alerts/AlertController.test.ts
git commit -m "AlertController: tab-title flash with visibilitychange restore"
```

---

### Task 3: `AlertController` — chime via Web Audio API

**Files:**
- Modify: `src/alerts/AlertController.ts`
- Modify: `src/alerts/AlertController.test.ts`

**Interfaces:**
- Consumes: `onPhaseTransition` from Tasks 1–2.
- Produces: chime side effect wired into `onPhaseTransition`.

- [ ] **Step 1: Write failing tests**

Append inside `describe('AlertController', ...)`, after the `title flash` block:

```ts
  describe('chime', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('creates an oscillator and gain node, connects them, and starts/stops the oscillator', () => {
      const instances: {
        createOscillator: ReturnType<typeof vi.fn>;
        createGain: ReturnType<typeof vi.fn>;
        destination: object;
        currentTime: number;
      }[] = [];

      class FakeOscillator {
        type = '';
        frequency = { value: 0 };
        connect = vi.fn();
        start = vi.fn();
        stop = vi.fn();
      }

      class FakeGain {
        gain = { value: 0 };
        connect = vi.fn();
      }

      class FakeAudioContext {
        currentTime = 0;
        destination = {};
        createOscillator = vi.fn(() => new FakeOscillator());
        createGain = vi.fn(() => new FakeGain());

        constructor() {
          instances.push(this);
        }
      }

      vi.stubGlobal('AudioContext', FakeAudioContext);

      const controller = new AlertController();
      controller.onPhaseTransition('shortBreak');

      expect(instances).toHaveLength(1);
      const ctx = instances[0];
      expect(ctx.createOscillator).toHaveBeenCalledTimes(1);
      expect(ctx.createGain).toHaveBeenCalledTimes(1);

      const oscillator = ctx.createOscillator.mock.results[0].value;
      const gain = ctx.createGain.mock.results[0].value;
      expect(oscillator.connect).toHaveBeenCalledWith(gain);
      expect(gain.connect).toHaveBeenCalledWith(ctx.destination);
      expect(oscillator.start).toHaveBeenCalledTimes(1);
      expect(oscillator.stop).toHaveBeenCalledTimes(1);
    });

    it('silently ignores a missing AudioContext rather than throwing', () => {
      vi.stubGlobal('AudioContext', undefined);
      const controller = new AlertController();
      expect(() => controller.onPhaseTransition('shortBreak')).not.toThrow();
    });

    it('silently ignores an AudioContext constructor that throws', () => {
      class ThrowingAudioContext {
        constructor() {
          throw new Error('autoplay blocked');
        }
      }
      vi.stubGlobal('AudioContext', ThrowingAudioContext);
      const controller = new AlertController();
      expect(() => controller.onPhaseTransition('shortBreak')).not.toThrow();
    });
  });
```

- [ ] **Step 2: Run tests, verify failure**

Run: `pnpm exec vitest run src/alerts/AlertController.test.ts`
Expected: FAIL — no `AudioContext` is ever constructed by `onPhaseTransition`.

- [ ] **Step 3: Implement the chime**

Replace the file's contents:

```ts
import type { Phase } from '../types';

const BANNER_DISMISS_MS = 5000;
const TITLE_FLASH_INTERVAL_MS = 1000;

type BannerHandler = (message: string | null) => void;

function messageForPhase(nextPhase: Phase): string {
  switch (nextPhase) {
    case 'shortBreak':
    case 'longBreak':
      return 'Break time!';
    case 'idle':
    case 'work':
      return 'Back to work!';
  }
}

export class AlertController {
  private readonly originalTitle: string;
  private titleFlashTimer: ReturnType<typeof setInterval> | null = null;
  private visibilityHandler: (() => void) | null = null;
  private bannerListeners = new Set<BannerHandler>();
  private bannerDismissTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.originalTitle = document.title;
  }

  onPhaseTransition(nextPhase: Phase): void {
    const message = messageForPhase(nextPhase);
    this.playChime();
    this.startTitleFlash(message);
    this.showBanner(message);
  }

  on(handler: BannerHandler): () => void {
    this.bannerListeners.add(handler);
    return () => {
      this.bannerListeners.delete(handler);
    };
  }

  private playChime(): void {
    try {
      const AudioContextClass = globalThis.AudioContext;
      if (!AudioContextClass) return;
      const ctx = new AudioContextClass();
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 880;
      gain.gain.value = 0.15;
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start();
      oscillator.stop(ctx.currentTime + 0.3);
    } catch {
      return;
    }
  }

  private startTitleFlash(message: string): void {
    this.stopTitleFlash();
    let showingMessage = true;
    document.title = message;
    this.titleFlashTimer = setInterval(() => {
      showingMessage = !showingMessage;
      document.title = showingMessage ? message : this.originalTitle;
    }, TITLE_FLASH_INTERVAL_MS);
    this.visibilityHandler = () => {
      if (document.visibilityState === 'visible') {
        this.stopTitleFlash();
      }
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  private stopTitleFlash(): void {
    if (this.titleFlashTimer !== null) {
      clearInterval(this.titleFlashTimer);
      this.titleFlashTimer = null;
    }
    if (this.visibilityHandler !== null) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    document.title = this.originalTitle;
  }

  private showBanner(message: string): void {
    if (this.bannerDismissTimer !== null) {
      clearTimeout(this.bannerDismissTimer);
    }
    this.emitBanner(message);
    this.bannerDismissTimer = setTimeout(() => {
      this.bannerDismissTimer = null;
      this.emitBanner(null);
    }, BANNER_DISMISS_MS);
  }

  private emitBanner(message: string | null): void {
    for (const listener of this.bannerListeners) {
      listener(message);
    }
  }
}
```

- [ ] **Step 4: Run tests, verify pass**

Run: `pnpm exec vitest run src/alerts/AlertController.test.ts`
Expected: PASS (15 tests).

- [ ] **Step 5: Commit**

```bash
git add src/alerts/AlertController.ts src/alerts/AlertController.test.ts
git commit -m "AlertController: Web Audio chime"
```

---

### Task 4: `WakeLockController`

**Files:**
- Modify: `src/wakelock/WakeLockController.ts`
- Create: `src/wakelock/WakeLockController.test.ts`

**Interfaces:**
- Produces: `WakeLockController.acquire(): Promise<void>`, `WakeLockController.release(): Promise<void>`.

- [ ] **Step 1: Write failing tests**

Write `src/wakelock/WakeLockController.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WakeLockController } from './WakeLockController';

afterEach(() => {
  Reflect.deleteProperty(navigator, 'wakeLock');
});

describe('WakeLockController', () => {
  it('requests a screen wake lock on acquire()', async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const request = vi.fn().mockResolvedValue({ release });
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });

    const controller = new WakeLockController();
    await controller.acquire();

    expect(request).toHaveBeenCalledWith('screen');
  });

  it('is idempotent: does not request a second lock if one is already held', async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const request = vi.fn().mockResolvedValue({ release });
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });

    const controller = new WakeLockController();
    await controller.acquire();
    await controller.acquire();

    expect(request).toHaveBeenCalledTimes(1);
  });

  it('releases the held sentinel on release()', async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const request = vi.fn().mockResolvedValue({ release });
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });

    const controller = new WakeLockController();
    await controller.acquire();
    await controller.release();

    expect(release).toHaveBeenCalledTimes(1);
  });

  it('is a no-op if release() is called when nothing is held', async () => {
    const controller = new WakeLockController();
    await expect(controller.release()).resolves.toBeUndefined();
  });

  it('is a no-op on a second release() call after the lock is already released', async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const request = vi.fn().mockResolvedValue({ release });
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });

    const controller = new WakeLockController();
    await controller.acquire();
    await controller.release();
    await controller.release();

    expect(release).toHaveBeenCalledTimes(1);
  });

  it('silently no-ops on acquire() when the Wake Lock API is unsupported', async () => {
    Reflect.deleteProperty(navigator, 'wakeLock');
    const controller = new WakeLockController();
    await expect(controller.acquire()).resolves.toBeUndefined();
  });
});
```

- [ ] **Step 2: Run tests, verify failure**

Run: `pnpm exec vitest run src/wakelock/WakeLockController.test.ts`
Expected: FAIL — `acquire`/`release` throw `Not implemented`.

- [ ] **Step 3: Implement `WakeLockController.ts`**

Replace the file's contents:

```ts
export class WakeLockController {
  private sentinel: WakeLockSentinel | null = null;

  async acquire(): Promise<void> {
    if (this.sentinel !== null) return;
    if (!('wakeLock' in navigator)) return;
    this.sentinel = await navigator.wakeLock.request('screen');
  }

  async release(): Promise<void> {
    if (this.sentinel === null) return;
    const sentinel = this.sentinel;
    this.sentinel = null;
    await sentinel.release();
  }
}
```

- [ ] **Step 4: Run tests, verify pass**

Run: `pnpm exec vitest run src/wakelock/WakeLockController.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/wakelock/WakeLockController.ts src/wakelock/WakeLockController.test.ts
git commit -m "WakeLockController: acquire/release, idempotent, degrades gracefully"
```

---

### Task 5: `formatDuration` pure helper

**Files:**
- Create: `src/routes/formatDuration.ts`
- Create: `src/routes/formatDuration.test.ts`

**Interfaces:**
- Produces: `formatDuration(remainingMs: number): string`.

- [ ] **Step 1: Write failing tests**

Write `src/routes/formatDuration.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { formatDuration } from './formatDuration';

describe('formatDuration', () => {
  it('formats whole minutes with zero seconds', () => {
    expect(formatDuration(25 * 60_000)).toBe('25:00');
  });

  it('pads single-digit minutes and seconds with a leading zero', () => {
    expect(formatDuration(5 * 60_000 + 9_000)).toBe('05:09');
  });

  it('rounds partial seconds to the nearest whole second', () => {
    expect(formatDuration(61_400)).toBe('01:01');
    expect(formatDuration(61_600)).toBe('01:02');
  });

  it('formats zero as 00:00', () => {
    expect(formatDuration(0)).toBe('00:00');
  });

  it('clamps negative remaining time to 00:00 rather than showing a negative duration', () => {
    expect(formatDuration(-5_000)).toBe('00:00');
  });

  it('formats durations over an hour without rolling into an hours component', () => {
    expect(formatDuration(90 * 60_000)).toBe('90:00');
  });
});
```

- [ ] **Step 2: Run tests, verify failure**

Run: `pnpm exec vitest run src/routes/formatDuration.test.ts`
Expected: FAIL — the module `./formatDuration` doesn't exist.

- [ ] **Step 3: Implement `formatDuration.ts`**

Write `src/routes/formatDuration.ts`:

```ts
export function formatDuration(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.round(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
```

- [ ] **Step 4: Run tests, verify pass**

Run: `pnpm exec vitest run src/routes/formatDuration.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/routes/formatDuration.ts src/routes/formatDuration.test.ts
git commit -m "routes: formatDuration pure MM:SS helper"
```

---

### Task 6: Orchestration hook — `useTimerSession`

**Files:**
- Create: `src/timer/useTimerSession.ts`
- Create: `src/timer/useTimerSession.test.ts`

**Interfaces:**
- Consumes: `TimerEngine` (`./TimerEngine`); `AlertController` (`../alerts/AlertController`, Tasks 1–3); `WakeLockController` (`../wakelock/WakeLockController`, Task 4); `loadSettings`, `saveSettings`, `DEFAULT_SETTINGS` (`../store/settingsStore`).
- Produces: `TimerSessionValue` interface and `useTimerSession(): TimerSessionValue`.

- [ ] **Step 1: Write failing tests**

Write `src/timer/useTimerSession.test.ts`:

```ts
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { useTimerSession } from './useTimerSession';
import { DEFAULT_SETTINGS, saveSettings } from '../store/settingsStore';
import { WakeLockController } from '../wakelock/WakeLockController';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  vi.useRealTimers();
});

async function renderLoadedSession() {
  const view = renderHook(() => useTimerSession());
  await act(async () => {
    await vi.waitFor(() => {
      expect(view.result.current.loading).toBe(false);
    });
  });
  return view;
}

describe('useTimerSession', () => {
  it('starts idle with loading=false and the default cadence once settings resolve', async () => {
    const { result } = await renderLoadedSession();
    expect(result.current.phase).toBe('idle');
    expect(result.current.longBreakCadence).toBe(DEFAULT_SETTINGS.timer.longBreakCadence);
    expect(result.current.completedWorkSessionsInCycle).toBe(0);
    expect(result.current.alertMessage).toBeNull();
  });

  it('start() transitions to work with remainingMs at or below the configured work duration', async () => {
    const { result } = await renderLoadedSession();
    act(() => {
      result.current.start();
    });
    expect(result.current.phase).toBe('work');
    expect(result.current.remainingMs).toBeGreaterThan(0);
    expect(result.current.remainingMs).toBeLessThanOrEqual(
      DEFAULT_SETTINGS.timer.workMinutes * 60_000,
    );
  });

  it('does not fire an alert banner for user-initiated start or skip actions', async () => {
    const { result } = await renderLoadedSession();
    act(() => {
      result.current.start();
    });
    expect(result.current.alertMessage).toBeNull();

    act(() => {
      result.current.skip();
    });
    expect(result.current.phase).toBe('shortBreak');
    expect(result.current.alertMessage).toBeNull();
  });

  it('pause() freezes remaining time (exposed via pausedRemainingMs) and resume() clears it', async () => {
    const { result } = await renderLoadedSession();
    act(() => {
      result.current.start();
    });
    act(() => {
      result.current.pause();
    });
    expect(result.current.pausedRemainingMs).not.toBeNull();

    act(() => {
      result.current.resume();
    });
    expect(result.current.pausedRemainingMs).toBeNull();
  });

  it('adjust() nudges remainingMs by the given delta', async () => {
    const { result } = await renderLoadedSession();
    act(() => {
      result.current.start();
    });
    const before = result.current.remainingMs;
    act(() => {
      result.current.adjust(60_000);
    });
    expect(result.current.remainingMs).toBeCloseTo(before + 60_000, -2);
  });

  it('reset() restores the full configured duration for the current phase', async () => {
    const { result } = await renderLoadedSession();
    act(() => {
      result.current.start();
    });
    act(() => {
      result.current.adjust(-10 * 60_000);
    });
    act(() => {
      result.current.reset();
    });
    expect(result.current.remainingMs).toBeCloseTo(
      DEFAULT_SETTINGS.timer.workMinutes * 60_000,
      -2,
    );
  });

  it('acquires the screen wake lock when entering work (wakeLockEnabled by default) and releases it on leaving work', async () => {
    const acquireSpy = vi.spyOn(WakeLockController.prototype, 'acquire').mockResolvedValue(undefined);
    const releaseSpy = vi.spyOn(WakeLockController.prototype, 'release').mockResolvedValue(undefined);

    const { result } = await renderLoadedSession();
    act(() => {
      result.current.start();
    });
    expect(acquireSpy).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.skip();
    });
    expect(releaseSpy).toHaveBeenCalledTimes(1);

    acquireSpy.mockRestore();
    releaseSpy.mockRestore();
  });

  it('does not acquire a wake lock when wakeLockEnabled is false in settings', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, wakeLockEnabled: false });
    const acquireSpy = vi.spyOn(WakeLockController.prototype, 'acquire').mockResolvedValue(undefined);
    const releaseSpy = vi.spyOn(WakeLockController.prototype, 'release').mockResolvedValue(undefined);

    const { result } = await renderLoadedSession();
    act(() => {
      result.current.start();
    });
    expect(acquireSpy).not.toHaveBeenCalled();
    expect(releaseSpy).toHaveBeenCalledTimes(1);

    acquireSpy.mockRestore();
    releaseSpy.mockRestore();
  });

  it('remainingMs decreases as fake time advances while the tick interval runs', async () => {
    const { result } = await renderLoadedSession();
    vi.useFakeTimers();
    act(() => {
      result.current.start();
    });
    const initialRemaining = result.current.remainingMs;

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(result.current.remainingMs).toBeLessThan(initialRemaining);
    expect(result.current.remainingMs).toBeCloseTo(initialRemaining - 60_000, -2);
  });

  it('auto-advances from work to a short break when the target end timestamp passes, and shows the alert banner', async () => {
    const { result } = await renderLoadedSession();
    vi.useFakeTimers();
    act(() => {
      result.current.start();
    });
    expect(result.current.phase).toBe('work');

    act(() => {
      vi.advanceTimersByTime(DEFAULT_SETTINGS.timer.workMinutes * 60_000 + 1000);
    });

    expect(result.current.phase).toBe('shortBreak');
    expect(result.current.completedWorkSessionsInCycle).toBe(1);
    expect(result.current.alertMessage).toBe('Break time!');
  });

  it('cleans up the tick interval on unmount', async () => {
    const { result, unmount } = await renderLoadedSession();
    vi.useFakeTimers();
    act(() => {
      result.current.start();
    });

    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');
    unmount();
    expect(clearIntervalSpy).toHaveBeenCalled();
    clearIntervalSpy.mockRestore();
  });
});
```

- [ ] **Step 2: Run tests, verify failure**

Run: `pnpm exec vitest run src/timer/useTimerSession.test.ts`
Expected: FAIL — the module `./useTimerSession` doesn't exist.

- [ ] **Step 3: Implement `useTimerSession.ts`**

Write `src/timer/useTimerSession.ts`:

```ts
import { useCallback, useEffect, useRef, useState } from 'react';
import { TimerEngine } from './TimerEngine';
import type { PhaseTransitionEvent, TimerEngineState } from './TimerEngine';
import { AlertController } from '../alerts/AlertController';
import { WakeLockController } from '../wakelock/WakeLockController';
import { DEFAULT_SETTINGS, loadSettings } from '../store/settingsStore';
import type { AppSettings, Phase } from '../types';

const TICK_INTERVAL_MS = 250;

const IDLE_ENGINE_STATE: TimerEngineState = {
  phase: 'idle',
  targetEndTimestamp: null,
  completedWorkSessionsInCycle: 0,
  pausedRemainingMs: null,
};

export interface TimerSessionValue {
  loading: boolean;
  phase: Phase;
  remainingMs: number;
  completedWorkSessionsInCycle: number;
  longBreakCadence: number;
  pausedRemainingMs: number | null;
  alertMessage: string | null;
  start: () => void;
  pause: () => void;
  resume: () => void;
  skip: () => void;
  reset: () => void;
  adjust: (deltaMs: number) => void;
}

export function useTimerSession(): TimerSessionValue {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [engineState, setEngineState] = useState<TimerEngineState>(IDLE_ENGINE_STATE);
  const [now, setNow] = useState(() => Date.now());
  const [alertMessage, setAlertMessage] = useState<string | null>(null);

  const engineRef = useRef<TimerEngine | null>(null);
  const alertControllerRef = useRef<AlertController | null>(null);
  const wakeLockControllerRef = useRef<WakeLockController | null>(null);

  if (alertControllerRef.current === null) {
    alertControllerRef.current = new AlertController();
  }
  if (wakeLockControllerRef.current === null) {
    wakeLockControllerRef.current = new WakeLockController();
  }

  useEffect(() => {
    let cancelled = false;
    loadSettings().then((loaded) => {
      if (cancelled) return;
      engineRef.current = new TimerEngine(loaded.timer);
      setSettings(loaded);
      setEngineState(engineRef.current.getState());
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const alertController = alertControllerRef.current;
    if (alertController === null) return;
    return alertController.on(setAlertMessage);
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (engine === null || settings === null) return;

    const handler = (event: PhaseTransitionEvent) => {
      setEngineState(engine.getState());
      setNow(Date.now());
      if (event.reason === 'complete') {
        alertControllerRef.current?.onPhaseTransition(event.nextPhase);
      }
      const wakeLockController = wakeLockControllerRef.current;
      if (wakeLockController === null) return;
      if (event.nextPhase === 'work' && settings.wakeLockEnabled) {
        void wakeLockController.acquire();
      } else {
        void wakeLockController.release();
      }
    };
    return engine.on(handler);
  }, [settings]);

  useEffect(() => {
    if (engineState.phase === 'idle') return;
    const engine = engineRef.current;
    if (engine === null) return;
    const interval = setInterval(() => {
      const currentTime = Date.now();
      engine.tick(currentTime);
      setNow(currentTime);
    }, TICK_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [engineState.phase]);

  const start = useCallback(() => {
    const engine = engineRef.current;
    if (engine === null) return;
    engine.start(Date.now());
    setEngineState(engine.getState());
    setNow(Date.now());
  }, []);

  const pause = useCallback(() => {
    const engine = engineRef.current;
    if (engine === null) return;
    engine.pause(Date.now());
    setEngineState(engine.getState());
    setNow(Date.now());
  }, []);

  const resume = useCallback(() => {
    const engine = engineRef.current;
    if (engine === null) return;
    engine.resume(Date.now());
    setEngineState(engine.getState());
    setNow(Date.now());
  }, []);

  const skip = useCallback(() => {
    const engine = engineRef.current;
    if (engine === null) return;
    engine.skip(Date.now());
    setEngineState(engine.getState());
    setNow(Date.now());
  }, []);

  const reset = useCallback(() => {
    const engine = engineRef.current;
    if (engine === null) return;
    engine.reset(Date.now());
    setEngineState(engine.getState());
    setNow(Date.now());
  }, []);

  const adjust = useCallback((deltaMs: number) => {
    const engine = engineRef.current;
    if (engine === null) return;
    engine.adjust(deltaMs, Date.now());
    setEngineState(engine.getState());
    setNow(Date.now());
  }, []);

  const remainingMs =
    engineState.pausedRemainingMs !== null
      ? engineState.pausedRemainingMs
      : engineState.targetEndTimestamp !== null
        ? Math.max(0, engineState.targetEndTimestamp - now)
        : 0;

  return {
    loading: settings === null,
    phase: engineState.phase,
    remainingMs,
    completedWorkSessionsInCycle: engineState.completedWorkSessionsInCycle,
    longBreakCadence: settings?.timer.longBreakCadence ?? DEFAULT_SETTINGS.timer.longBreakCadence,
    pausedRemainingMs: engineState.pausedRemainingMs,
    alertMessage,
    start,
    pause,
    resume,
    skip,
    reset,
    adjust,
  };
}
```

- [ ] **Step 4: Run tests, verify pass**

Run: `pnpm exec vitest run src/timer/useTimerSession.test.ts`
Expected: PASS (11 tests).

- [ ] **Step 5: Commit**

```bash
git add src/timer/useTimerSession.ts src/timer/useTimerSession.test.ts
git commit -m "timer: useTimerSession orchestration hook (engine + settings + alerts + wake lock)"
```

---

### Task 7: `TimerProvider` / `useTimerContext`

**Files:**
- Create: `src/timer/TimerProvider.tsx`
- Create: `src/timer/TimerProvider.test.tsx`

**Interfaces:**
- Consumes: `useTimerSession`, `TimerSessionValue` from Task 6.
- Produces: `TimerProvider` (component), `useTimerContext(): TimerSessionValue`.

- [ ] **Step 1: Write failing tests**

Write `src/timer/TimerProvider.test.tsx`:

```tsx
import { beforeEach, describe, expect, it } from 'vitest';
import { render, renderHook, screen } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { TimerProvider, useTimerContext } from './TimerProvider';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

function Probe() {
  const { loading, phase } = useTimerContext();
  return <div data-testid="probe">{loading ? 'loading' : phase}</div>;
}

function OtherProbe() {
  const { loading, phase } = useTimerContext();
  return <div data-testid="other-probe">{loading ? 'loading' : phase}</div>;
}

describe('TimerProvider / useTimerContext', () => {
  it('throws a descriptive error when useTimerContext is used outside a TimerProvider', () => {
    expect(() => renderHook(() => useTimerContext())).toThrow(/TimerProvider/);
  });

  it('provides the timer session state to a descendant component', async () => {
    render(
      <TimerProvider>
        <Probe />
      </TimerProvider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent('loading');
    await screen.findByText('idle');
  });

  it('shares a single underlying session across multiple consumers', async () => {
    render(
      <TimerProvider>
        <Probe />
        <OtherProbe />
      </TimerProvider>,
    );
    await screen.findByText('idle');
    expect(screen.getByTestId('probe')).toHaveTextContent('idle');
    expect(screen.getByTestId('other-probe')).toHaveTextContent('idle');
  });
});
```

- [ ] **Step 2: Run tests, verify failure**

Run: `pnpm exec vitest run src/timer/TimerProvider.test.tsx`
Expected: FAIL — the module `./TimerProvider` doesn't exist.

- [ ] **Step 3: Implement `TimerProvider.tsx`**

Write `src/timer/TimerProvider.tsx`:

```tsx
import { createContext, useContext, type ReactNode } from 'react';
import { useTimerSession, type TimerSessionValue } from './useTimerSession';

const TimerContext = createContext<TimerSessionValue | null>(null);

export function TimerProvider({ children }: { children: ReactNode }) {
  const session = useTimerSession();
  return <TimerContext.Provider value={session}>{children}</TimerContext.Provider>;
}

export function useTimerContext(): TimerSessionValue {
  const context = useContext(TimerContext);
  if (context === null) {
    throw new Error('useTimerContext must be used within a TimerProvider');
  }
  return context;
}
```

- [ ] **Step 4: Run tests, verify pass**

Run: `pnpm exec vitest run src/timer/TimerProvider.test.tsx`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/timer/TimerProvider.tsx src/timer/TimerProvider.test.tsx
git commit -m "timer: TimerProvider context + useTimerContext"
```

---

### Task 8: Wire `TimerProvider` + global alert banner into `App.tsx`

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`

**Interfaces:**
- Consumes: `TimerProvider`, `useTimerContext` (Task 7).

This task deliberately comes **before** Task 9 (`TimerView`). `TimerView` still just renders `<h1>Timer</h1>` at this point — it isn't changed here and doesn't yet call `useTimerContext()` — so this task's only job is making `App.tsx` provide the context that Task 9 will consume next. Doing it in this order means `pnpm test` stays green after every commit in this plan (see "Resolved design decisions").

- [ ] **Step 1: Write failing test**

Replace the contents of `src/App.test.tsx`:

```tsx
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import App from './App';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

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

  it('renders no alert banner by default', () => {
    render(
      <MemoryRouter initialEntries={['/stats']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run tests, verify pass on the current (pre-`TimerProvider`) `App.tsx`**

Run: `pnpm exec vitest run src/App.test.tsx`
Expected: PASS (4 tests) — even before Step 3's implementation change, since the current `App.tsx` doesn't call `loadSettings()` or render anything with `role="status"`, so nothing here actually exercises new behavior yet. This step is a checkpoint, not a red/green cycle: it confirms the `fake-indexeddb` `beforeEach` addition doesn't break the three pre-existing route assertions before you touch `App.tsx` itself. The real verification for this task is Step 4, confirming the same 4 tests still pass — for a *different, now-real* reason — once `TimerProvider` is wired in.

- [ ] **Step 3: Implement `App.tsx`**

Replace the file's contents:

```tsx
import { NavLink, Route, Routes } from 'react-router-dom';
import TimerView from './routes/TimerView';
import StatsView from './routes/StatsView';
import SettingsView from './routes/SettingsView';
import { TimerProvider, useTimerContext } from './timer/TimerProvider';

function AlertBanner() {
  const { alertMessage } = useTimerContext();
  if (alertMessage === null) return null;
  return <div role="status">{alertMessage}</div>;
}

export default function App() {
  return (
    <TimerProvider>
      <nav>
        <NavLink to="/">Timer</NavLink>
        <NavLink to="/stats">Stats</NavLink>
        <NavLink to="/settings">Settings</NavLink>
      </nav>
      <AlertBanner />
      <Routes>
        <Route path="/" element={<TimerView />} />
        <Route path="/stats" element={<StatsView />} />
        <Route path="/settings" element={<SettingsView />} />
      </Routes>
    </TimerProvider>
  );
}
```

- [ ] **Step 4: Run tests, verify pass**

Run: `pnpm exec vitest run src/App.test.tsx`
Expected: PASS (4 tests) — now meaningfully exercising `TimerProvider` (each route render triggers `loadSettings()` via the real `fake-indexeddb` reset from `beforeEach`) and confirming no banner renders while `alertMessage` is `null`.

- [ ] **Step 5: Commit**

```bash
git add src/App.tsx src/App.test.tsx
git commit -m "App: mount TimerProvider once above Routes; render global alert banner"
```

---

### Task 9: `TimerView` component

**Files:**
- Modify: `src/routes/TimerView.tsx`
- Create: `src/routes/TimerView.test.tsx`

**Interfaces:**
- Consumes: `useTimerContext` (Task 7, already wired into `App.tsx` by Task 8), `formatDuration` (Task 5).

- [ ] **Step 1: Write failing tests**

Write `src/routes/TimerView.test.tsx`:

```tsx
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import TimerView from './TimerView';
import { TimerProvider } from '../timer/TimerProvider';
import { DEFAULT_SETTINGS } from '../store/settingsStore';
import { formatDuration } from './formatDuration';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

function renderTimerView() {
  return render(
    <TimerProvider>
      <TimerView />
    </TimerProvider>,
  );
}

describe('TimerView', () => {
  it('renders the Timer heading immediately', () => {
    renderTimerView();
    expect(screen.getByRole('heading', { name: 'Timer' })).toBeInTheDocument();
  });

  it('shows only a Start button and "Ready" once settings have loaded, while idle', async () => {
    renderTimerView();
    const startButton = await screen.findByRole('button', { name: 'Start' });
    expect(startButton).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.getByLabelText('time remaining')).toHaveTextContent(formatDuration(0));
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();
  });

  it('shows the work phase, full duration, and running controls after Start is clicked', async () => {
    renderTimerView();
    const startButton = await screen.findByRole('button', { name: 'Start' });
    fireEvent.click(startButton);

    expect(screen.getByText('Work')).toBeInTheDocument();
    expect(screen.getByLabelText('time remaining')).toHaveTextContent(
      formatDuration(DEFAULT_SETTINGS.timer.workMinutes * 60_000),
    );
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '-1 min' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+1 min' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
  });

  it('switches Pause to Resume once clicked, and back again', async () => {
    renderTimerView();
    const startButton = await screen.findByRole('button', { name: 'Start' });
    fireEvent.click(startButton);

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
  });

  it('adjust buttons nudge the displayed remaining time', async () => {
    renderTimerView();
    const startButton = await screen.findByRole('button', { name: 'Start' });
    fireEvent.click(startButton);
    const before = screen.getByLabelText('time remaining').textContent;

    fireEvent.click(screen.getByRole('button', { name: '-1 min' }));
    const after = screen.getByLabelText('time remaining').textContent;

    expect(after).not.toBe(before);
  });

  it('renders one cycle-position dot per configured cadence, none filled before any work session completes', async () => {
    renderTimerView();
    await screen.findByRole('button', { name: 'Start' });
    expect(screen.getAllByRole('listitem')).toHaveLength(DEFAULT_SETTINGS.timer.longBreakCadence);
    expect(screen.queryAllByLabelText('completed session')).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run tests, verify failure**

Run: `pnpm exec vitest run src/routes/TimerView.test.tsx`
Expected: FAIL — `TimerView` only renders `<h1>Timer</h1>`, no controls/labels exist.

- [ ] **Step 3: Implement `TimerView.tsx`**

Replace the file's contents:

```tsx
import { useTimerContext } from '../timer/TimerProvider';
import { formatDuration } from './formatDuration';
import type { Phase } from '../types';

const PHASE_LABELS: Record<Phase, string> = {
  idle: 'Ready',
  work: 'Work',
  shortBreak: 'Short Break',
  longBreak: 'Long Break',
};

export default function TimerView() {
  const {
    loading,
    phase,
    remainingMs,
    completedWorkSessionsInCycle,
    longBreakCadence,
    pausedRemainingMs,
    start,
    pause,
    resume,
    skip,
    reset,
    adjust,
  } = useTimerContext();

  return (
    <>
      <h1>Timer</h1>
      {loading ? (
        <p>Loading…</p>
      ) : (
        <>
          <p>{PHASE_LABELS[phase]}</p>
          <p aria-label="time remaining">{formatDuration(remainingMs)}</p>
          <ul aria-label="Cycle progress">
            {Array.from({ length: longBreakCadence }, (_, index) => (
              <li
                key={index}
                aria-label={
                  index < completedWorkSessionsInCycle ? 'completed session' : 'pending session'
                }
              >
                {index < completedWorkSessionsInCycle ? '●' : '○'}
              </li>
            ))}
          </ul>
          {phase === 'idle' ? (
            <button onClick={start}>Start</button>
          ) : (
            <>
              {pausedRemainingMs === null ? (
                <button onClick={pause}>Pause</button>
              ) : (
                <button onClick={resume}>Resume</button>
              )}
              <button onClick={skip}>Skip</button>
              <button onClick={reset}>Reset</button>
              <button onClick={() => adjust(-60_000)}>-1 min</button>
              <button onClick={() => adjust(60_000)}>+1 min</button>
            </>
          )}
        </>
      )}
    </>
  );
}
```

- [ ] **Step 4: Run tests, verify pass**

Run: `pnpm exec vitest run src/routes/TimerView.test.tsx`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/routes/TimerView.tsx src/routes/TimerView.test.tsx
git commit -m "TimerView: phase label, countdown, cycle dots, phase-appropriate controls"
```

---

### Task 10: Full verification pass

**Files:** none (verification only).

- [ ] **Step 1: Typecheck**

Run: `pnpm exec tsc -b --force`
Expected: exits 0.

- [ ] **Step 2: Lint**

Run: `pnpm lint`
Expected: exits 0. (`react-refresh/only-export-components` may warn on `TimerProvider.tsx` for exporting both a component and `useTimerContext` — it's configured as `'warn'`, not `'error'`, so this does not fail the build.)

- [ ] **Step 3: Full test suite**

Run: `pnpm test`
Expected: PASS, all test files green — every file created/modified in this plan, plus the pre-existing `src/timer/TimerEngine.test.ts` and `src/store/*.test.ts` suites, all unaffected.

- [ ] **Step 4: Manual smoke check**

Run: `pnpm dev`, open the app, click Start on the Timer view, confirm the countdown ticks, Pause/Resume/Skip/Reset/±1min work, navigate to Stats and back and confirm the countdown kept running (this specifically exercises the Task 8-before-Task-9 ordering decision — the running `TimerEngine`/interval must survive the route change), and let (or skip through, via repeated ±1min then Skip) a work session complete to confirm the chime/title-flash/banner and auto-start into a break, then confirm the break-to-idle transition requires a manual Start.

## Verification (end-to-end)

- Each task's Step 4 leaves its own test file green in isolation — the primary correctness signal throughout, same as the prior two plans.
- Task 6's tests are the highest-risk/highest-value in this plan: they prove the orchestration hook correctly (a) waits for real `fake-indexeddb`-backed settings before doing anything (always under real timers — see "Resolved design decisions"), (b) only fires alerts on natural completion (not user actions), (c) wires the wake-lock gate to `settings.wakeLockEnabled`, and (d) drives the countdown via the tick interval to a real natural phase transition.
- Task 7's tests prove the context plumbing itself (throw outside provider, shared singleton across consumers) without re-testing engine logic.
- Task 8 is the architecturally critical wiring point: `TimerProvider` sits above `<Routes>` in `App.tsx`, so a running timer's `setInterval` and `TimerEngine` instance are never torn down by route navigation — and because Task 8 lands before Task 9 changes `TimerView` to depend on that context, `pnpm test` never goes red between these two commits.
- Task 10 is the final gate: `pnpm exec tsc -b`, `pnpm lint`, `pnpm test` must all exit 0, and the manual smoke check specifically confirms the cross-route survival property that's impractical to assert in a unit test.

## Toolchain gotcha discovered during Task 6

`await act(async () => { await vi.waitFor(...) })` deadlocks 100% of the time in this repo's exact dependency versions (React 19.2.8, `@testing-library/react` 16.3.2, Vitest 4.1.10) — confirmed by isolated repro (reproduced with a minimal hook and a plain `setTimeout`-driven state update, no IndexedDB/fake-timer involvement, ruling out the fake-timer/`setImmediate` fragility this plan was already watching for). The fix is to await `vi.waitFor(...)` bare, without an outer `act()` wrapper, when the condition being awaited is an async state update settling (e.g. "settings finished loading"); keep using `act()` around synchronous state-mutating calls and `vi.advanceTimersByTime(...)` as usual. Any future plan's test helpers that await an async hook's initial-load state should use the bare form directly rather than rediscovering this deadlock.

## Notes for the next plan

The next plan is the **Settings view**. What it needs from this plan:

- Read current settings via `loadSettings()` (`src/store/settingsStore.ts`, already built) to populate the form; write back via `saveSettings()` on submit — no changes needed to `settingsStore` itself.
- **Open question this plan deliberately does not solve:** `useTimerSession` (`src/timer/useTimerSession.ts`) loads settings exactly once, on mount, into a `TimerEngine` constructed from `settings.timer` at that moment. Because `TimerProvider` is mounted once in `App.tsx` for the app's whole lifetime (per this plan's design), if the user edits durations/cadence in Settings while it's alive, the running `TimerEngine`'s `settings` (captured in its constructor, `readonly settings: TimerSettings`) will **not** update, and `useTimerSession`'s own `settings` state (used for `longBreakCadence` display and the wake-lock gate) also won't refresh unless something explicitly re-triggers `loadSettings()`. The Settings plan must decide: (a) reconstruct/replace the `TimerEngine` instance when settings change (losing any in-progress phase — arguably fine per SPEC §4's stance that in-progress state isn't sacred, but jarring mid-focus), (b) only apply new settings to the *next* phase/session, or (c) require the user to be idle before settings changes take effect. This is a UX/product question, not a technical constraint from this plan's code.
- `wakeLockEnabled` toggling has the same open question — does turning it off mid-work-session release an already-held lock immediately, or only apply next phase?
- `TimerView` currently hard-codes phase labels (`PHASE_LABELS` in `src/routes/TimerView.tsx`) and button copy — no i18n/theme hooks exist yet; Settings' `theme` field (light/dark) isn't consumed by any component yet (no CSS/theming work was in scope for this plan either).
- This plan's `TimerView` intentionally has zero styling beyond semantic HTML — SPEC §10's "minimal and calm... one large timer as the focal point" visual design is entirely unaddressed and is a separate, later concern (not blocking Settings, but worth flagging so it isn't assumed done).
- Tracking/session-history logging (Tier B, SPEC §4/§7/§8) is still completely unwired — `useTimerSession`'s `engine.on()` handler never calls `recordCompletedSession`. Whichever plan does that should reuse the same `event.workSessionCompletedNaturally` flag `TimerEngine` already exposes, gated on `settings.trackingEnabled`, most naturally added right alongside the existing alert/wake-lock branches in `useTimerSession`'s `engine.on(handler)` effect.
- **From the final whole-branch review:** `TimerEngine.advancePhase` hard-codes the auto-start behavior (work→break always auto-starts running; break→idle always waits for manual Start) and never consults `settings.autoStartBreaks`/`autoStartWork` — this matches the `TimerEngine` plan's own "Resolved design decisions" (auto-start was deliberately made fixed, not settings-gated) and v1's default behavior is correct, but the Settings plan will find those two toggles have no effect if it wires them into a form. Confirm intentionally inert, or scope a decision to remove/repurpose them, before shipping a Settings UI that implies they do something.
- **Minor, not blocking:** `AlertController`/`WakeLockController` instances constructed inside `useTimerSession` have no disposal path on unmount (title-flash interval, `visibilitychange` listener, and a held wake lock all persist past unmount) — harmless today since `TimerProvider` mounts once for the app's lifetime, but worth a `dispose()` if a future plan ever makes the provider's lifetime conditional. Also minor: the idle state shows `00:00` rather than a preview of the configured work duration — a UX polish opportunity for a later styling pass, not a defect.
