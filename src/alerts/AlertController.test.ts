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
});
