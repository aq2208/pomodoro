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
