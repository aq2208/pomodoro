import type { SessionRecord, Task } from '../types';

export function loadTasks(): Promise<Task[]> {
  throw new Error('Not implemented');
}

export function loadSessionHistory(): Promise<SessionRecord[]> {
  throw new Error('Not implemented');
}
