export type Phase = 'idle' | 'work' | 'shortBreak' | 'longBreak';

export interface TimerSettings {
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakCadence: number;
  autoStartBreaks: boolean;
  autoStartWork: boolean;
}

export type Theme = 'light' | 'dark';

export type AmbientSound =
  | 'rain'
  | 'coffeeShop'
  | 'forest'
  | 'whiteNoise'
  | 'brownNoise'
  | 'ocean'
  | 'fireplace';

export interface AppSettings {
  timer: TimerSettings;
  theme: Theme;
  ambientSound: AmbientSound | null;
  ambientVolume: number;
  wakeLockEnabled: boolean;
  trackingEnabled: boolean;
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
