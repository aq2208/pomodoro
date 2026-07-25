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
