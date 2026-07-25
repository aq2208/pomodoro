import type { SessionRecord, Task } from '../types';
import { TASKS_STORE, withStore } from './db';

export async function loadTasks(): Promise<Task[]> {
  return withStore<Task[]>(TASKS_STORE, 'readonly', (store) => store.getAll());
}

export async function saveTask(task: Task): Promise<void> {
  await withStore(TASKS_STORE, 'readwrite', (store) => store.put(task));
}

export function loadSessionHistory(): Promise<SessionRecord[]> {
  throw new Error('Not implemented');
}
