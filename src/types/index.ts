export type Phase = 'idle' | 'work' | 'shortBreak' | 'longBreak';

export interface TimerSettings {
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakCadence: number;
  autoStartBreaks: boolean;
  autoStartWork: boolean;
}

export interface Task {
  id: string;
  name: string;
  archived: boolean;
}

export interface SessionRecord {
  id: string;
  taskId: string | null;
  phase: 'work';
  completedAt: string;
  durationMinutes: number;
}
