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
