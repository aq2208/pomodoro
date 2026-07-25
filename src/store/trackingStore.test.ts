import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  loadTasks,
  saveTask,
  loadSessionHistory,
  recordCompletedSession,
  loadDailyGoalSessions,
  saveDailyGoalSessions,
  DEFAULT_DAILY_GOAL_SESSIONS,
} from './trackingStore';
import type { SessionRecord, Task } from '../types';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

describe('trackingStore', () => {
  describe('tasks', () => {
    it('returns an empty array when no tasks have been saved', async () => {
      const tasks = await loadTasks();
      expect(tasks).toEqual([]);
    });

    it('saves a new task and loads it back', async () => {
      const task: Task = { id: 'task-1', name: 'Write report', archived: false };
      await saveTask(task);
      const tasks = await loadTasks();
      expect(tasks).toEqual([task]);
    });

    it('upserts by id, so saving with the same id updates in place (used for rename)', async () => {
      await saveTask({ id: 'task-1', name: 'Write report', archived: false });
      await saveTask({ id: 'task-1', name: 'Write final report', archived: false });
      const tasks = await loadTasks();
      expect(tasks).toEqual([{ id: 'task-1', name: 'Write final report', archived: false }]);
    });

    it('archiving a task sets archived to true without removing it', async () => {
      await saveTask({ id: 'task-1', name: 'Write report', archived: false });
      await saveTask({ id: 'task-1', name: 'Write report', archived: true });
      const tasks = await loadTasks();
      expect(tasks).toEqual([{ id: 'task-1', name: 'Write report', archived: true }]);
    });
  });

  describe('session history', () => {
    it('returns an empty array when no sessions have been recorded', async () => {
      const history = await loadSessionHistory();
      expect(history).toEqual([]);
    });

    it('records a completed session and loads it back', async () => {
      const record: SessionRecord = {
        id: 'session-1',
        taskId: 'task-1',
        phase: 'work',
        completedAt: '2026-07-25T10:00:00.000Z',
        durationMinutes: 25,
      };
      await recordCompletedSession(record);
      const history = await loadSessionHistory();
      expect(history).toEqual([record]);
    });

    it('records multiple sessions', async () => {
      const first: SessionRecord = {
        id: 'session-1',
        taskId: null,
        phase: 'work',
        completedAt: '2026-07-25T10:00:00.000Z',
        durationMinutes: 25,
      };
      const second: SessionRecord = {
        id: 'session-2',
        taskId: null,
        phase: 'work',
        completedAt: '2026-07-25T11:00:00.000Z',
        durationMinutes: 25,
      };
      await recordCompletedSession(first);
      await recordCompletedSession(second);
      const history = await loadSessionHistory();
      expect(history).toHaveLength(2);
      expect(history).toEqual(expect.arrayContaining([first, second]));
    });
  });

  describe('daily goal', () => {
    it('returns the default daily goal when none has been saved', async () => {
      const goal = await loadDailyGoalSessions();
      expect(goal).toBe(DEFAULT_DAILY_GOAL_SESSIONS);
    });

    it('saves and loads a custom daily goal', async () => {
      await saveDailyGoalSessions(12);
      const goal = await loadDailyGoalSessions();
      expect(goal).toBe(12);
    });
  });
});
