import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { loadTasks, saveTask } from './trackingStore';
import type { Task } from '../types';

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
});
