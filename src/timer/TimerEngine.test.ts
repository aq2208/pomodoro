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
});
