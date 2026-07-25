import type { AppSettings } from '../types';
import { SETTINGS_STORE, withStore } from './db';

const SETTINGS_KEY = 'settings';

export const DEFAULT_SETTINGS: AppSettings = {
  timer: {
    workMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    longBreakCadence: 4,
    autoStartBreaks: true,
    autoStartWork: false,
  },
  theme: 'light',
  ambientSound: null,
  ambientVolume: 0.5,
  wakeLockEnabled: true,
  trackingEnabled: false,
};

export async function loadSettings(): Promise<AppSettings> {
  const stored = await withStore<AppSettings | undefined>(SETTINGS_STORE, 'readonly', (store) =>
    store.get(SETTINGS_KEY),
  );
  return stored ?? DEFAULT_SETTINGS;
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await withStore(SETTINGS_STORE, 'readwrite', (store) => store.put(settings, SETTINGS_KEY));
}
