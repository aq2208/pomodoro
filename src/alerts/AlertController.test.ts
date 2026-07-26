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
});
