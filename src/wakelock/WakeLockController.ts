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
