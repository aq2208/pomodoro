# TimerEngine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

## Context

The Pomodoro PWA skeleton (scaffolded 2026-07-25) has typed-but-unimplemented stubs for every architectural module named in SPEC.md §12 — every method in `src/timer/`, `src/store/`, `src/stats/`, `src/audio/`, `src/alerts/`, `src/wakelock/` currently just `throw new Error('Not implemented')`. `TimerEngine` is the foundational module: every other planned module (session-history logging in `store`, `AudioController`'s work/break pausing, `AlertController`'s transition chimes, `WakeLockController`'s acquire/release) and every UI view will end up subscribing to its phase-transition events, so it needs to be built — and its trickiest product rules gotten exactly right — before anything else.

The rules that make this state machine non-trivial: countdown must be timestamp-driven (a wall-clock target-end time), not a decrementing tick counter, so it survives browser-throttled background tabs (SPEC §3); auto-start is asymmetric (work→break always auto-starts, break→work always waits for the user) rather than symmetric or settings-gated; a long break replaces the short break every Nth *completed* work session (SPEC §3); and a work session only counts toward that cadence — and will only ever be eligible for history logging by the future `store` module — if it runs to completion without being skipped or reset (SPEC §4). Getting this exactly right now avoids rework later, since `store` and the stats views will trust `TimerEngine`'s event stream as the sole source of truth for what happened.

This plan implements `TimerEngine` in full under TDD, scoped strictly to `src/timer/TimerEngine.ts` and `src/timer/TimerEngine.test.ts`. No other files change.

## Resolved design decisions (confirmed with the user before finalizing this plan)

- **Long-break cadence and Skip:** a work session only advances `completedWorkSessionsInCycle` if it completes naturally. Skipping a work session still transitions to a break (skip's job is "move to the next phase"), but does not count toward the cadence — it never brings you closer to a long break.
- **Auto-start is fixed, not settings-gated:** SPEC §3 describes the work→break/break→work auto-start split as an intentional, unconditional rule, not something the user configures per session. `TimerEngine` ignores `TimerSettings.autoStartBreaks` / `autoStartWork` entirely and always applies the fixed rule. Those two fields stay defined-but-unused on `TimerSettings` for now (this plan's scope excludes modifying `src/types/index.ts`) — whether they get removed, repurposed, or left inert is a call for whenever the Settings-view plan is written, not this one.

## Global Constraints

- Scope is strictly `src/timer/TimerEngine.ts` and `src/timer/TimerEngine.test.ts`. No other files are touched.
- `TimerEngine` imports only from `../types` (`Phase`, `TimerSettings`). No React, no IndexedDB, no other `src/` module.
- `Phase` and `TimerSettings` in `src/types/index.ts` are not modified.
- No method calls `Date.now()`, `setInterval`, or `setTimeout` internally. `start`, `pause`, `resume`, `skip`, `reset`, `adjust`, and `tick` all take `now: number` (and `adjust` additionally takes `deltaMs: number`) as explicit parameters — this is what makes the engine deterministically unit-testable with plain numbers, no fake-timer library needed.
- Calling a control method from an invalid state throws a descriptive `Error` (programmer-error guard — future UI is expected to only expose valid controls for the current state).
- `getState()` returns a shallow copy of a flat, all-primitive-fields object, so callers can't corrupt internal state by mutating the returned value.
- `TimerEngine.test.ts` stays one file (small and cohesive) — the existing single test grows in place.
- No comments in the implementation beyond what's necessary, matching the existing stub's style.

### Implementation notes

- **"Running" vs "paused" and control validity:** SPEC §3 lists Pause/Resume/Skip/Reset/Adjust together as "controls available while a phase is running." Pause and Resume each gate on their own specific sub-state (`pause` requires running-not-paused, `resume` requires paused); Skip/Reset/Adjust are valid during an active (non-idle) phase whether or not it's currently paused — a paused timer must still be skippable/resettable/adjustable.
- **Adjust clamping:** `adjust` clamps remaining time to a minimum of 0 rather than throwing or completing the phase synchronously — it's a pure countdown nudge, not a "complete the phase" action. If it clamps to 0, the very next `tick()` call detects and processes the completion through the normal completion path, keeping `adjust`'s own behavior simple and never phase-transition-emitting.
- **Reset while paused:** restores the frozen remaining time to the full phase duration but does not un-pause. SPEC doesn't address this combination explicitly; not auto-resuming as a side effect of Reset is the more conservative, less-surprising choice.
- **Skip's break-type logic:** shares the same `advancePhase(now, reason)` path as natural completion; the only difference is whether `completedWorkSessionsInCycle` increments before the short-vs-long-break decision. A `nextCount > 0` guard prevents a skip of the very first work session in a fresh cycle (counter still 0) from misfiring `0 % cadence === 0` into an incorrect long break.

---

### Task 1: State shape, event pub/sub, and `start()`

**Files:**
- Modify: `src/timer/TimerEngine.ts`
- Modify: `src/timer/TimerEngine.test.ts`

**Interfaces:**
- Produces: `TimerEngineState` (extended with `pausedRemainingMs: number | null`), `PhaseTransitionEvent`, `PhaseTransitionReason`, `TimerEngine.on()`, `TimerEngine.start()`.

- [ ] **Step 1: Write failing tests for `start()`, event emission, and `getState()` immutability**

Replace the top of `src/timer/TimerEngine.test.ts` (keep the existing `it('starts idle...')` test in place inside the `describe('TimerEngine', ...)` block, add the rest around it):

```ts
import { describe, expect, it, vi } from 'vitest';
import { TimerEngine } from './TimerEngine';
import type { TimerSettings } from '../types';

const settings: TimerSettings = {
  workMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakCadence: 4,
  autoStartBreaks: true,
  autoStartWork: false,
};

const T0 = 1_753_430_400_000;

describe('TimerEngine', () => {
  it('starts idle with the configured work duration available', () => {
    const engine = new TimerEngine(settings);
    const state = engine.getState();
    expect(state.phase).toBe('idle');
    expect(state.targetEndTimestamp).toBeNull();
    expect(state.completedWorkSessionsInCycle).toBe(0);
  });

  describe('start', () => {
    it('transitions idle -> work with a target end timestamp 25 minutes out', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      const state = engine.getState();
      expect(state.phase).toBe('work');
      expect(state.targetEndTimestamp).toBe(T0 + 25 * 60_000);
      expect(state.pausedRemainingMs).toBeNull();
    });

    it('throws when called while not idle', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      expect(() => engine.start(T0 + 1000)).toThrow(/not idle/);
    });

    it('emits a phase-transition event describing idle -> work', () => {
      const engine = new TimerEngine(settings);
      const handler = vi.fn();
      engine.on(handler);
      engine.start(T0);
      expect(handler).toHaveBeenCalledWith({
        previousPhase: 'idle',
        nextPhase: 'work',
        reason: 'start',
        workSessionCompletedNaturally: false,
        at: T0,
      });
    });
  });

  describe('getState', () => {
    it('returns a copy that cannot be used to mutate internal state', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      const state = engine.getState();
      state.phase = 'idle';
      state.completedWorkSessionsInCycle = 99;
      expect(engine.getState().phase).toBe('work');
      expect(engine.getState().completedWorkSessionsInCycle).toBe(0);
    });
  });
});
```

- [ ] **Step 2: Run tests, verify failure**

Run: `pnpm exec vitest run src/timer/TimerEngine.test.ts`
Expected: FAIL — `engine.start` is not a function / `TimerEngineState` has no `pausedRemainingMs`.

- [ ] **Step 3: Implement `TimerEngine.ts`**

```ts
import type { Phase, TimerSettings } from '../types';

export interface TimerEngineState {
  phase: Phase;
  targetEndTimestamp: number | null;
  completedWorkSessionsInCycle: number;
  pausedRemainingMs: number | null;
}

export type PhaseTransitionReason = 'start' | 'complete' | 'skip';

export interface PhaseTransitionEvent {
  previousPhase: Phase;
  nextPhase: Phase;
  reason: PhaseTransitionReason;
  workSessionCompletedNaturally: boolean;
  at: number;
}

type PhaseTransitionHandler = (event: PhaseTransitionEvent) => void;

export class TimerEngine {
  private state: TimerEngineState = {
    phase: 'idle',
    targetEndTimestamp: null,
    completedWorkSessionsInCycle: 0,
    pausedRemainingMs: null,
  };

  private listeners = new Set<PhaseTransitionHandler>();

  constructor(readonly settings: TimerSettings) {}

  getState(): TimerEngineState {
    return { ...this.state };
  }

  on(handler: PhaseTransitionHandler): () => void {
    this.listeners.add(handler);
    return () => {
      this.listeners.delete(handler);
    };
  }

  start(now: number): void {
    if (this.state.phase !== 'idle') {
      throw new Error(`Cannot start: timer is not idle (current phase: "${this.state.phase}")`);
    }
    const previousPhase = this.state.phase;
    this.state = {
      phase: 'work',
      targetEndTimestamp: now + this.phaseDurationMs('work'),
      completedWorkSessionsInCycle: this.state.completedWorkSessionsInCycle,
      pausedRemainingMs: null,
    };
    this.emit({
      previousPhase,
      nextPhase: 'work',
      reason: 'start',
      workSessionCompletedNaturally: false,
      at: now,
    });
  }

  private phaseDurationMs(phase: Phase): number {
    switch (phase) {
      case 'work':
        return this.settings.workMinutes * 60_000;
      case 'shortBreak':
        return this.settings.shortBreakMinutes * 60_000;
      case 'longBreak':
        return this.settings.longBreakMinutes * 60_000;
      case 'idle':
        return 0;
    }
  }

  private emit(event: PhaseTransitionEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
```

- [ ] **Step 4: Run tests, verify pass**

Run: `pnpm exec vitest run src/timer/TimerEngine.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/timer/TimerEngine.ts src/timer/TimerEngine.test.ts
git commit -m "TimerEngine: state shape, event pub/sub, start()"
```

---

### Task 2: `tick()` — natural work completion (single-cycle, pre-cadence)

**Files:**
- Modify: `src/timer/TimerEngine.ts`
- Modify: `src/timer/TimerEngine.test.ts`

**Interfaces:**
- Consumes: `start()` from Task 1.
- Produces: `tick()`, private `advancePhase()` (partial — always routes work→shortBreak, break→idle; cadence added in Task 3).

- [ ] **Step 1: Write failing tests**

Append inside `describe('TimerEngine', ...)`:

```ts
  describe('tick', () => {
    it('is a no-op before the target end timestamp is reached', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      engine.tick(T0 + 25 * 60_000 - 1);
      expect(engine.getState().phase).toBe('work');
    });

    it('is a no-op while idle', () => {
      const engine = new TimerEngine(settings);
      engine.tick(T0);
      expect(engine.getState().phase).toBe('idle');
    });

    it('completes work naturally and auto-starts a short break', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      const completeAt = T0 + 25 * 60_000;
      engine.tick(completeAt);
      const state = engine.getState();
      expect(state.phase).toBe('shortBreak');
      expect(state.completedWorkSessionsInCycle).toBe(1);
      expect(state.targetEndTimestamp).toBe(completeAt + 5 * 60_000);
    });

    it('emits a phase-transition event flagging the natural work completion', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      const handler = vi.fn();
      engine.on(handler);
      const completeAt = T0 + 25 * 60_000;
      engine.tick(completeAt);
      expect(handler).toHaveBeenCalledWith({
        previousPhase: 'work',
        nextPhase: 'shortBreak',
        reason: 'complete',
        workSessionCompletedNaturally: true,
        at: completeAt,
      });
    });

    it('returns to idle when a short break completes naturally, without resetting the cycle count', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      let now = T0 + 25 * 60_000;
      engine.tick(now);
      now += 5 * 60_000;
      engine.tick(now);
      const state = engine.getState();
      expect(state.phase).toBe('idle');
      expect(state.targetEndTimestamp).toBeNull();
      expect(state.completedWorkSessionsInCycle).toBe(1);
    });
  });

  describe('event subscription', () => {
    it('on() returns an unsubscribe function that stops further notifications', () => {
      const engine = new TimerEngine(settings);
      const handler = vi.fn();
      const unsubscribe = engine.on(handler);
      engine.start(T0);
      expect(handler).toHaveBeenCalledTimes(1);
      unsubscribe();
      engine.tick(T0 + 25 * 60_000);
      expect(handler).toHaveBeenCalledTimes(1);
    });
  });
```

- [ ] **Step 2: Run tests, verify failure**

Run: `pnpm exec vitest run src/timer/TimerEngine.test.ts`
Expected: FAIL — `engine.tick` is not a function.

- [ ] **Step 3: Implement `tick()` and `advancePhase()`**

Add to `TimerEngine.ts` (after `start`, before `phaseDurationMs`):

```ts
  tick(now: number): void {
    if (this.state.phase === 'idle') return;
    if (this.state.pausedRemainingMs !== null) return;
    const targetEndTimestamp = this.state.targetEndTimestamp;
    if (targetEndTimestamp === null || now < targetEndTimestamp) return;
    this.advancePhase(now, 'complete');
  }

  private advancePhase(now: number, reason: 'complete' | 'skip'): void {
    const previousPhase = this.state.phase;
    let nextCount = this.state.completedWorkSessionsInCycle;
    let nextPhase: Phase;

    if (previousPhase === 'work') {
      if (reason === 'complete') {
        nextCount = this.state.completedWorkSessionsInCycle + 1;
      }
      nextPhase = 'shortBreak';
    } else {
      nextPhase = 'idle';
    }

    const workSessionCompletedNaturally = previousPhase === 'work' && reason === 'complete';

    this.state =
      nextPhase === 'idle'
        ? {
            phase: 'idle',
            targetEndTimestamp: null,
            completedWorkSessionsInCycle: nextCount,
            pausedRemainingMs: null,
          }
        : {
            phase: nextPhase,
            targetEndTimestamp: now + this.phaseDurationMs(nextPhase),
            completedWorkSessionsInCycle: nextCount,
            pausedRemainingMs: null,
          };

    this.emit({
      previousPhase,
      nextPhase,
      reason,
      workSessionCompletedNaturally,
      at: now,
    });
  }
```

- [ ] **Step 4: Run tests, verify pass**

Run: `pnpm exec vitest run src/timer/TimerEngine.test.ts`
Expected: PASS (11 tests).

- [ ] **Step 5: Commit**

```bash
git add src/timer/TimerEngine.ts src/timer/TimerEngine.test.ts
git commit -m "TimerEngine: tick() and natural phase completion"
```

---

### Task 3: Long-break cadence

**Files:**
- Modify: `src/timer/TimerEngine.ts`
- Modify: `src/timer/TimerEngine.test.ts`

**Interfaces:**
- Consumes: `tick()`/`advancePhase()` from Task 2.
- Produces: cadence-aware `advancePhase()` — every Nth completed work session yields a `longBreak`, and a completed `longBreak` resets `completedWorkSessionsInCycle` to 0.

- [ ] **Step 1: Write failing tests**

Append:

```ts
  describe('long break cadence', () => {
    it('replaces the short break with a long break on the Nth completed work session', () => {
      const engine = new TimerEngine(settings);
      let now = T0;
      for (let i = 0; i < 3; i++) {
        engine.start(now);
        now += 25 * 60_000;
        engine.tick(now);
        now += 5 * 60_000;
        engine.tick(now);
      }
      expect(engine.getState().completedWorkSessionsInCycle).toBe(3);

      engine.start(now);
      now += 25 * 60_000;
      engine.tick(now);
      const state = engine.getState();
      expect(state.phase).toBe('longBreak');
      expect(state.completedWorkSessionsInCycle).toBe(4);
      expect(state.targetEndTimestamp).toBe(now + 15 * 60_000);
    });

    it('resets the cycle count to 0 once the long break completes naturally', () => {
      const engine = new TimerEngine(settings);
      let now = T0;
      for (let i = 0; i < 3; i++) {
        engine.start(now);
        now += 25 * 60_000;
        engine.tick(now);
        now += 5 * 60_000;
        engine.tick(now);
      }
      engine.start(now);
      now += 25 * 60_000;
      engine.tick(now);
      now += 15 * 60_000;
      engine.tick(now);
      const state = engine.getState();
      expect(state.phase).toBe('idle');
      expect(state.completedWorkSessionsInCycle).toBe(0);
    });
  });
```

- [ ] **Step 2: Run tests, verify failure**

Run: `pnpm exec vitest run src/timer/TimerEngine.test.ts`
Expected: FAIL — phase is `shortBreak` instead of `longBreak` at the 4th completion.

- [ ] **Step 3: Implement cadence logic**

Replace the body of `advancePhase` in `TimerEngine.ts`:

```ts
  private advancePhase(now: number, reason: 'complete' | 'skip'): void {
    const previousPhase = this.state.phase;
    let nextCount = this.state.completedWorkSessionsInCycle;
    let nextPhase: Phase;

    if (previousPhase === 'work') {
      if (reason === 'complete') {
        nextCount = this.state.completedWorkSessionsInCycle + 1;
      }
      const isCadenceComplete = nextCount > 0 && nextCount % this.settings.longBreakCadence === 0;
      nextPhase = isCadenceComplete ? 'longBreak' : 'shortBreak';
    } else {
      nextPhase = 'idle';
      if (previousPhase === 'longBreak') {
        nextCount = 0;
      }
    }

    const workSessionCompletedNaturally = previousPhase === 'work' && reason === 'complete';

    this.state =
      nextPhase === 'idle'
        ? {
            phase: 'idle',
            targetEndTimestamp: null,
            completedWorkSessionsInCycle: nextCount,
            pausedRemainingMs: null,
          }
        : {
            phase: nextPhase,
            targetEndTimestamp: now + this.phaseDurationMs(nextPhase),
            completedWorkSessionsInCycle: nextCount,
            pausedRemainingMs: null,
          };

    this.emit({
      previousPhase,
      nextPhase,
      reason,
      workSessionCompletedNaturally,
      at: now,
    });
  }
```

- [ ] **Step 4: Run tests, verify pass**

Run: `pnpm exec vitest run src/timer/TimerEngine.test.ts`
Expected: PASS (13 tests).

- [ ] **Step 5: Commit**

```bash
git add src/timer/TimerEngine.ts src/timer/TimerEngine.test.ts
git commit -m "TimerEngine: long-break cadence"
```

---

### Task 4: `skip()`

**Files:**
- Modify: `src/timer/TimerEngine.ts`
- Modify: `src/timer/TimerEngine.test.ts`

**Interfaces:**
- Consumes: `advancePhase()` from Task 3 (already reason-agnostic on the counter — only increments on `'complete'`).
- Produces: `skip()`.

- [ ] **Step 1: Write failing tests**

Append:

```ts
  describe('skip', () => {
    it('throws when called while idle', () => {
      const engine = new TimerEngine(settings);
      expect(() => engine.skip(T0)).toThrow(/idle/);
    });

    it('skipping a work session advances to a short break without incrementing the cycle count', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      engine.skip(T0 + 1000);
      const state = engine.getState();
      expect(state.phase).toBe('shortBreak');
      expect(state.completedWorkSessionsInCycle).toBe(0);
    });

    it('emits an event with workSessionCompletedNaturally = false for a skipped work session', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      const handler = vi.fn();
      engine.on(handler);
      engine.skip(T0 + 1000);
      expect(handler).toHaveBeenCalledWith({
        previousPhase: 'work',
        nextPhase: 'shortBreak',
        reason: 'skip',
        workSessionCompletedNaturally: false,
        at: T0 + 1000,
      });
    });

    it('skipping the Nth work session does NOT trigger a long break, since the cycle count is not incremented', () => {
      const engine = new TimerEngine(settings);
      let now = T0;
      for (let i = 0; i < 3; i++) {
        engine.start(now);
        now += 25 * 60_000;
        engine.tick(now);
        now += 5 * 60_000;
        engine.tick(now);
      }
      expect(engine.getState().completedWorkSessionsInCycle).toBe(3);

      engine.start(now);
      engine.skip(now + 1000);
      const state = engine.getState();
      expect(state.phase).toBe('shortBreak');
      expect(state.completedWorkSessionsInCycle).toBe(3);
    });

    it('skipping a short break returns to idle without resetting the cycle count', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      engine.skip(T0 + 1000);
      const afterFirstSkip = engine.getState();
      engine.skip((afterFirstSkip.targetEndTimestamp as number) - 1000);
      const state = engine.getState();
      expect(state.phase).toBe('idle');
      expect(state.completedWorkSessionsInCycle).toBe(0);
    });

    it('skipping a long break returns to idle and resets the cycle count to 0', () => {
      const engine = new TimerEngine(settings);
      let now = T0;
      for (let i = 0; i < 3; i++) {
        engine.start(now);
        now += 25 * 60_000;
        engine.tick(now);
        now += 5 * 60_000;
        engine.tick(now);
      }
      engine.start(now);
      now += 25 * 60_000;
      engine.tick(now);
      engine.skip(now + 1000);
      const state = engine.getState();
      expect(state.phase).toBe('idle');
      expect(state.completedWorkSessionsInCycle).toBe(0);
    });
  });
```

- [ ] **Step 2: Run tests, verify failure**

Run: `pnpm exec vitest run src/timer/TimerEngine.test.ts`
Expected: FAIL — `engine.skip` is not a function.

- [ ] **Step 3: Implement `skip()`**

Add to `TimerEngine.ts` (after `tick`):

```ts
  skip(now: number): void {
    if (this.state.phase === 'idle') {
      throw new Error('Cannot skip: timer is idle');
    }
    this.advancePhase(now, 'skip');
  }
```

- [ ] **Step 4: Run tests, verify pass**

Run: `pnpm exec vitest run src/timer/TimerEngine.test.ts`
Expected: PASS (19 tests).

- [ ] **Step 5: Commit**

```bash
git add src/timer/TimerEngine.ts src/timer/TimerEngine.test.ts
git commit -m "TimerEngine: skip()"
```

---

### Task 5: `pause()` / `resume()`

**Files:**
- Modify: `src/timer/TimerEngine.ts`
- Modify: `src/timer/TimerEngine.test.ts`

**Interfaces:**
- Consumes: `start()`, `tick()`, `skip()` from prior tasks.
- Produces: `pause()`, `resume()`. Adds an integration test verifying `skip()` also works from the paused sub-state.

- [ ] **Step 1: Write failing tests**

Append:

```ts
  describe('pause / resume', () => {
    it('throws when pausing while idle', () => {
      const engine = new TimerEngine(settings);
      expect(() => engine.pause(T0)).toThrow(/idle/);
    });

    it('freezes the remaining time on pause and does not advance on tick while paused', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      engine.pause(T0 + 60_000);
      const paused = engine.getState();
      expect(paused.targetEndTimestamp).toBeNull();
      expect(paused.pausedRemainingMs).toBe(24 * 60_000);

      engine.tick(T0 + 60 * 60_000);
      expect(engine.getState().phase).toBe('work');
    });

    it('throws when pausing an already-paused timer', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      engine.pause(T0 + 1000);
      expect(() => engine.pause(T0 + 2000)).toThrow(/already paused/);
    });

    it('throws when resuming a timer that is not paused', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      expect(() => engine.resume(T0 + 1000)).toThrow(/not paused/);
    });

    it('resumes by recomputing the target end timestamp from the frozen remaining time', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      engine.pause(T0 + 60_000);
      engine.resume(T0 + 10 * 60_000);
      const state = engine.getState();
      expect(state.pausedRemainingMs).toBeNull();
      expect(state.targetEndTimestamp).toBe(T0 + 10 * 60_000 + 24 * 60_000);
    });

    it('skip() also works from a paused phase and transitions to a running next phase', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      engine.pause(T0 + 60_000);
      engine.skip(T0 + 70_000);
      const state = engine.getState();
      expect(state.phase).toBe('shortBreak');
      expect(state.pausedRemainingMs).toBeNull();
      expect(state.targetEndTimestamp).toBe(T0 + 70_000 + 5 * 60_000);
    });
  });
```

- [ ] **Step 2: Run tests, verify failure**

Run: `pnpm exec vitest run src/timer/TimerEngine.test.ts`
Expected: FAIL — `engine.pause`/`engine.resume` are not functions.

- [ ] **Step 3: Implement `pause()` and `resume()`**

Add to `TimerEngine.ts` (after `skip`):

```ts
  pause(now: number): void {
    if (this.state.phase === 'idle') {
      throw new Error('Cannot pause: timer is idle');
    }
    if (this.state.pausedRemainingMs !== null) {
      throw new Error('Cannot pause: timer is already paused');
    }
    const targetEndTimestamp = this.state.targetEndTimestamp as number;
    const remaining = Math.max(0, targetEndTimestamp - now);
    this.state = {
      ...this.state,
      targetEndTimestamp: null,
      pausedRemainingMs: remaining,
    };
  }

  resume(now: number): void {
    if (this.state.pausedRemainingMs === null) {
      throw new Error('Cannot resume: timer is not paused');
    }
    const remaining = this.state.pausedRemainingMs;
    this.state = {
      ...this.state,
      targetEndTimestamp: now + remaining,
      pausedRemainingMs: null,
    };
  }
```

- [ ] **Step 4: Run tests, verify pass**

Run: `pnpm exec vitest run src/timer/TimerEngine.test.ts`
Expected: PASS (25 tests).

- [ ] **Step 5: Commit**

```bash
git add src/timer/TimerEngine.ts src/timer/TimerEngine.test.ts
git commit -m "TimerEngine: pause() and resume()"
```

---

### Task 6: `adjust()`

**Files:**
- Modify: `src/timer/TimerEngine.ts`
- Modify: `src/timer/TimerEngine.test.ts`

**Interfaces:**
- Consumes: `start()`, `pause()`, `tick()` from prior tasks.
- Produces: `adjust(deltaMs, now)`.

- [ ] **Step 1: Write failing tests**

Append:

```ts
  describe('adjust', () => {
    it('throws when adjusting while idle', () => {
      const engine = new TimerEngine(settings);
      expect(() => engine.adjust(60_000, T0)).toThrow(/idle/);
    });

    it('nudges the running target end timestamp by the given delta', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      engine.adjust(60_000, T0 + 1000);
      expect(engine.getState().targetEndTimestamp).toBe(T0 + 25 * 60_000 + 60_000);

      engine.adjust(-2 * 60_000, T0 + 2000);
      expect(engine.getState().targetEndTimestamp).toBe(T0 + 25 * 60_000 + 60_000 - 2 * 60_000);
    });

    it('clamps remaining time to 0 rather than going negative, letting the next tick complete it', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      engine.adjust(-999 * 60_000, T0 + 1000);
      const state = engine.getState();
      expect(state.targetEndTimestamp).toBe(T0 + 1000);

      engine.tick(T0 + 1000);
      expect(engine.getState().phase).toBe('shortBreak');
    });

    it('adjusts the frozen remaining time while paused', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      engine.pause(T0 + 60_000);
      engine.adjust(60_000, T0 + 70_000);
      expect(engine.getState().pausedRemainingMs).toBe(25 * 60_000);
    });
  });
```

- [ ] **Step 2: Run tests, verify failure**

Run: `pnpm exec vitest run src/timer/TimerEngine.test.ts`
Expected: FAIL — `engine.adjust` is not a function.

- [ ] **Step 3: Implement `adjust()`**

Add to `TimerEngine.ts` (after `resume`):

```ts
  adjust(deltaMs: number, now: number): void {
    if (this.state.phase === 'idle') {
      throw new Error('Cannot adjust: timer is idle');
    }
    if (this.state.pausedRemainingMs !== null) {
      const newRemaining = Math.max(0, this.state.pausedRemainingMs + deltaMs);
      this.state = { ...this.state, pausedRemainingMs: newRemaining };
      return;
    }
    const targetEndTimestamp = this.state.targetEndTimestamp as number;
    const currentRemaining = targetEndTimestamp - now;
    const newRemaining = Math.max(0, currentRemaining + deltaMs);
    this.state = { ...this.state, targetEndTimestamp: now + newRemaining };
  }
```

- [ ] **Step 4: Run tests, verify pass**

Run: `pnpm exec vitest run src/timer/TimerEngine.test.ts`
Expected: PASS (29 tests).

- [ ] **Step 5: Commit**

```bash
git add src/timer/TimerEngine.ts src/timer/TimerEngine.test.ts
git commit -m "TimerEngine: adjust()"
```

---

### Task 7: `reset()`

**Files:**
- Modify: `src/timer/TimerEngine.ts`
- Modify: `src/timer/TimerEngine.test.ts`

**Interfaces:**
- Consumes: `start()`, `tick()`, `pause()`, `on()` from prior tasks.
- Produces: `reset(now)`.

- [ ] **Step 1: Write failing tests**

Append:

```ts
  describe('reset', () => {
    it('throws when resetting while idle', () => {
      const engine = new TimerEngine(settings);
      expect(() => engine.reset(T0)).toThrow(/idle/);
    });

    it('restarts the current running phase from its full configured duration', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      engine.tick(T0 + 25 * 60_000);
      engine.reset(T0 + 25 * 60_000 + 60_000);
      const state = engine.getState();
      expect(state.phase).toBe('shortBreak');
      expect(state.targetEndTimestamp).toBe(T0 + 25 * 60_000 + 60_000 + 5 * 60_000);
    });

    it('does not change phase, count, or fire an event', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      const handler = vi.fn();
      engine.on(handler);
      engine.reset(T0 + 1000);
      expect(handler).not.toHaveBeenCalled();
      expect(engine.getState().completedWorkSessionsInCycle).toBe(0);
    });

    it('resets the frozen remaining time to full duration while paused, keeping it paused', () => {
      const engine = new TimerEngine(settings);
      engine.start(T0);
      engine.pause(T0 + 60_000);
      engine.reset(T0 + 70_000);
      const state = engine.getState();
      expect(state.pausedRemainingMs).toBe(25 * 60_000);
      expect(state.targetEndTimestamp).toBeNull();
    });
  });
```

- [ ] **Step 2: Run tests, verify failure**

Run: `pnpm exec vitest run src/timer/TimerEngine.test.ts`
Expected: FAIL — `engine.reset` is not a function.

- [ ] **Step 3: Implement `reset()`**

Add to `TimerEngine.ts` (after `adjust`):

```ts
  reset(now: number): void {
    if (this.state.phase === 'idle') {
      throw new Error('Cannot reset: timer is idle');
    }
    const fullDuration = this.phaseDurationMs(this.state.phase);
    if (this.state.pausedRemainingMs !== null) {
      this.state = { ...this.state, pausedRemainingMs: fullDuration };
    } else {
      this.state = { ...this.state, targetEndTimestamp: now + fullDuration };
    }
  }
```

- [ ] **Step 4: Run tests, verify pass**

Run: `pnpm exec vitest run src/timer/TimerEngine.test.ts`
Expected: PASS (32 tests).

- [ ] **Step 5: Commit**

```bash
git add src/timer/TimerEngine.ts src/timer/TimerEngine.test.ts
git commit -m "TimerEngine: reset()"
```

---

### Task 8: Full verification pass

**Files:** none (verification only).

- [ ] **Step 1: Typecheck**

Run: `pnpm exec tsc -b`
Expected: exits 0.

- [ ] **Step 2: Lint**

Run: `pnpm lint`
Expected: exits 0.

- [ ] **Step 3: Full test suite**

Run: `pnpm test`
Expected: PASS, all test files green — `src/timer/TimerEngine.test.ts` plus the pre-existing `src/App.test.tsx` routing tests, unaffected since this plan only touches `src/timer/`.

## Verification (end-to-end)

- After every task's Step 4, `src/timer/TimerEngine.test.ts` is green in isolation — this is the primary correctness signal, since the whole point of the timestamp-driven design is deterministic behavior verifiable with plain numeric inputs (no real clock, no fake-timer library).
- Task 3/4's tests already exercise the highest-risk behavior end-to-end: three full work/break cycles, a 4th work completion correctly triggering a `longBreak` instead of `shortBreak`, the long break completing and resetting the cycle counter to 0, and confirming a *skipped* 4th work session does *not* trigger the long break.
- Task 8 is the final gate: `pnpm exec tsc -b`, `pnpm lint`, `pnpm test` must all exit 0, and the pre-existing routing test suite (`src/App.test.tsx`, unrelated to this plan) must remain green, confirming no cross-module breakage.
- This plan produces no UI surface, so there is nothing to click through in a browser — verification is entirely through the test suite and static checks above.

## Notes for the next plan

The `store` plan (Tier B session-history logging, per SPEC.md §4/§5/§8) is the natural next consumer of `TimerEngine`. What it needs from this engine:

- Subscribe via `engine.on(handler)` where `handler: (event: PhaseTransitionEvent) => void`.
- A `SessionRecord` should be written **only** when `event.workSessionCompletedNaturally === true` — this is exactly SPEC §4's "a work session counts only if it runs to completion" rule; skipped/reset-interrupted work sessions must never reach history, and this flag is precisely gated on that.
- `event.at` (the `now` passed to whichever call triggered the transition) is the right source for `SessionRecord.completedAt` — convert to an ISO string at the store boundary; `TimerEngine` intentionally stays timestamp-agnostic (plain numbers) and doesn't know about `Date`/ISO formatting.
- `SessionRecord.durationMinutes` should come from `settings.workMinutes` as configured — but if `adjust()` was used mid-session, the *effective* duration served differs from the configured one, and `TimerEngine` doesn't separately track "duration actually served." Decide explicitly in the `store` plan whether adjusted time should be reflected in `durationMinutes`, or whether the configured value is always logged regardless of adjustments made.
- `TimerEngine` has no concept of `Task`/`taskId` — task selection (SPEC §7) is a UI/store concern threaded through externally (e.g. a React hook holding both "currently selected task" and the `TimerEngine` instance, joining the two only when constructing a `SessionRecord` off a `workSessionCompletedNaturally` event).
- SPEC §4 requires that no in-progress timer state survives a reload — `TimerEngine` gets this "for free" simply by never being given persistence. The `store` plan should *not* attempt to save/restore `TimerEngineState` across reloads; a fresh reload should always construct a brand-new idle `TimerEngine`.
- The engine performs no ambient-audio, wake-lock, or alert side effects itself — `AudioController`/`AlertController`/`WakeLockController` (none built yet) are also just future `on()` subscribers of the same event stream; no changes to `TimerEngine` should be needed to support them.
