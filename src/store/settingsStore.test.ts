import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from './settingsStore';
import type { AppSettings } from '../types';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

describe('settingsStore', () => {
  it('returns default settings when nothing has been saved yet', async () => {
    const settings = await loadSettings();
    expect(settings).toEqual(DEFAULT_SETTINGS);
  });

  it('round-trips saved settings', async () => {
    const custom: AppSettings = {
      timer: {
        workMinutes: 50,
        shortBreakMinutes: 10,
        longBreakMinutes: 30,
        longBreakCadence: 3,
        autoStartBreaks: true,
        autoStartWork: false,
      },
      theme: 'dark',
      ambientSound: 'rain',
      ambientVolume: 0.8,
      wakeLockEnabled: false,
      trackingEnabled: true,
    };
    await saveSettings(custom);
    const loaded = await loadSettings();
    expect(loaded).toEqual(custom);
  });

  it('overwrites previously saved settings rather than merging', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, theme: 'dark' });
    await saveSettings({ ...DEFAULT_SETTINGS, ambientVolume: 0.2 });
    const loaded = await loadSettings();
    expect(loaded.theme).toBe('light');
    expect(loaded.ambientVolume).toBe(0.2);
  });
});
