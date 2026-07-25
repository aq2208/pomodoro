import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { exportAllData, importAllData } from './exportImport';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from './settingsStore';
import {
  loadTasks,
  saveTask,
  loadSessionHistory,
  recordCompletedSession,
  loadDailyGoalSessions,
  saveDailyGoalSessions,
  DEFAULT_DAILY_GOAL_SESSIONS,
} from './trackingStore';
import type { AppSettings, SessionRecord, Task } from '../types';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

const customSettings: AppSettings = {
  ...DEFAULT_SETTINGS,
  theme: 'dark',
  trackingEnabled: true,
};

const task: Task = { id: 'task-1', name: 'Write report', archived: false };

const session: SessionRecord = {
  id: 'session-1',
  taskId: 'task-1',
  phase: 'work',
  completedAt: '2026-07-25T10:00:00.000Z',
  durationMinutes: 25,
};

describe('exportAllData', () => {
  it('bundles settings, tasks, session history, and the daily goal', async () => {
    await saveSettings(customSettings);
    await saveTask(task);
    await recordCompletedSession(session);
    await saveDailyGoalSessions(10);

    const exported = await exportAllData(() => new Date('2026-07-25T12:00:00.000Z'));

    expect(exported.version).toBe(1);
    expect(exported.exportedAt).toBe('2026-07-25T12:00:00.000Z');
    expect(exported.settings).toEqual(customSettings);
    expect(exported.tasks).toEqual([task]);
    expect(exported.sessionHistory).toEqual([session]);
    expect(exported.dailyGoalSessions).toBe(10);
  });

  it('exports defaults when nothing has been saved', async () => {
    const exported = await exportAllData();
    expect(exported.settings).toEqual(DEFAULT_SETTINGS);
    expect(exported.tasks).toEqual([]);
    expect(exported.sessionHistory).toEqual([]);
    expect(exported.dailyGoalSessions).toBe(DEFAULT_DAILY_GOAL_SESSIONS);
  });
});

describe('importAllData', () => {
  it('restores settings, tasks, session history, and the daily goal', async () => {
    await importAllData({
      version: 1,
      exportedAt: '2026-07-25T12:00:00.000Z',
      settings: customSettings,
      tasks: [task],
      sessionHistory: [session],
      dailyGoalSessions: 10,
    });

    expect(await loadSettings()).toEqual(customSettings);
    expect(await loadTasks()).toEqual([task]);
    expect(await loadSessionHistory()).toEqual([session]);
    expect(await loadDailyGoalSessions()).toBe(10);
  });

  it('fully replaces existing tasks and session history rather than merging', async () => {
    await saveTask({ id: 'stale-task', name: 'Old task', archived: false });
    await recordCompletedSession({
      id: 'stale-session',
      taskId: null,
      phase: 'work',
      completedAt: '2020-01-01T00:00:00.000Z',
      durationMinutes: 25,
    });

    await importAllData({
      version: 1,
      exportedAt: '2026-07-25T12:00:00.000Z',
      settings: DEFAULT_SETTINGS,
      tasks: [task],
      sessionHistory: [session],
      dailyGoalSessions: DEFAULT_DAILY_GOAL_SESSIONS,
    });

    expect(await loadTasks()).toEqual([task]);
    expect(await loadSessionHistory()).toEqual([session]);
  });
});
