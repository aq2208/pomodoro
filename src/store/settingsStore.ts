import type { TimerSettings } from '../types';

export function loadSettings(): Promise<TimerSettings> {
  throw new Error('Not implemented');
}

export function saveSettings(_settings: TimerSettings): Promise<void> {
  throw new Error('Not implemented');
}
