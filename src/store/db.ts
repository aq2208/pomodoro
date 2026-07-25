export const DB_NAME = 'pomodoro';
export const DB_VERSION = 1;

export function openDatabase(): Promise<IDBDatabase> {
  throw new Error('Not implemented');
}
