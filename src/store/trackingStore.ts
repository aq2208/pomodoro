import type { SessionRecord, Task } from '../types';
import { TASKS_STORE, SESSION_HISTORY_STORE, TRACKING_META_STORE, withStore } from './db';

const DAILY_GOAL_KEY = 'trackingMeta';
export const DEFAULT_DAILY_GOAL_SESSIONS = 8;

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

export async function loadDailyGoalSessions(): Promise<number> {
  const stored = await withStore<{ dailyGoalSessions: number } | undefined>(
    TRACKING_META_STORE,
    'readonly',
    (store) => store.get(DAILY_GOAL_KEY),
  );
  return stored?.dailyGoalSessions ?? DEFAULT_DAILY_GOAL_SESSIONS;
}

export async function saveDailyGoalSessions(dailyGoalSessions: number): Promise<void> {
  await withStore(TRACKING_META_STORE, 'readwrite', (store) =>
    store.put({ dailyGoalSessions }, DAILY_GOAL_KEY),
  );
}
