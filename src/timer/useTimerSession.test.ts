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
  await vi.waitFor(() => {
    expect(view.result.current.loading).toBe(false);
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
    expect(result.current.remainingMs).toBeCloseTo(DEFAULT_SETTINGS.timer.workMinutes * 60_000, -2);
  });

  it('acquires the screen wake lock when entering work (wakeLockEnabled by default) and releases it on leaving work', async () => {
    const acquireSpy = vi
      .spyOn(WakeLockController.prototype, 'acquire')
      .mockResolvedValue(undefined);
    const releaseSpy = vi
      .spyOn(WakeLockController.prototype, 'release')
      .mockResolvedValue(undefined);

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
    const acquireSpy = vi
      .spyOn(WakeLockController.prototype, 'acquire')
      .mockResolvedValue(undefined);
    const releaseSpy = vi
      .spyOn(WakeLockController.prototype, 'release')
      .mockResolvedValue(undefined);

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
