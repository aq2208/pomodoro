import type { AppSettings, SessionRecord, Task } from '../types';
import { TASKS_STORE, SESSION_HISTORY_STORE, clearStore } from './db';
import { loadSettings, saveSettings } from './settingsStore';
import {
  loadTasks,
  saveTask,
  loadSessionHistory,
  recordCompletedSession,
  loadDailyGoalSessions,
  saveDailyGoalSessions,
} from './trackingStore';

export interface ExportedData {
  version: 1;
  exportedAt: string;
  settings: AppSettings;
  tasks: Task[];
  sessionHistory: SessionRecord[];
  dailyGoalSessions: number;
}

export async function exportAllData(now: () => Date = () => new Date()): Promise<ExportedData> {
  const [settings, tasks, sessionHistory, dailyGoalSessions] = await Promise.all([
    loadSettings(),
    loadTasks(),
    loadSessionHistory(),
    loadDailyGoalSessions(),
  ]);
  return {
    version: 1,
    exportedAt: now().toISOString(),
    settings,
    tasks,
    sessionHistory,
    dailyGoalSessions,
  };
}

export async function importAllData(data: ExportedData): Promise<void> {
  await saveSettings(data.settings);
  await saveDailyGoalSessions(data.dailyGoalSessions);

  await clearStore(TASKS_STORE);
  for (const task of data.tasks) {
    await saveTask(task);
  }

  await clearStore(SESSION_HISTORY_STORE);
  for (const record of data.sessionHistory) {
    await recordCompletedSession(record);
  }
}
