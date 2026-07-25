import type { SessionRecord, Task } from '../types';
import { TASKS_STORE, SESSION_HISTORY_STORE, withStore } from './db';

export async function loadTasks(): Promise<Task[]> {
  return withStore<Task[]>(TASKS_STORE, 'readonly', (store) => store.getAll());
}

export async function saveTask(task: Task): Promise<void> {
  await withStore(TASKS_STORE, 'readwrite', (store) => store.put(task));
}

export async function loadSessionHistory(): Promise<SessionRecord[]> {
  return withStore<SessionRecord[]>(SESSION_HISTORY_STORE, 'readonly', (store) => store.getAll());
}

export async function recordCompletedSession(record: SessionRecord): Promise<void> {
  await withStore(SESSION_HISTORY_STORE, 'readwrite', (store) => store.add(record));
}
