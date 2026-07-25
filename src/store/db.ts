export const DB_NAME = 'pomodoro';
export const DB_VERSION = 1;

export const SETTINGS_STORE = 'settings';
export const TRACKING_META_STORE = 'trackingMeta';
export const TASKS_STORE = 'tasks';
export const SESSION_HISTORY_STORE = 'sessionHistory';

export function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SETTINGS_STORE)) {
        db.createObjectStore(SETTINGS_STORE);
      }
      if (!db.objectStoreNames.contains(TRACKING_META_STORE)) {
        db.createObjectStore(TRACKING_META_STORE);
      }
      if (!db.objectStoreNames.contains(TASKS_STORE)) {
        db.createObjectStore(TASKS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(SESSION_HISTORY_STORE)) {
        const sessionStore = db.createObjectStore(SESSION_HISTORY_STORE, { keyPath: 'id' });
        sessionStore.createIndex('completedAt', 'completedAt');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function withStore<T = unknown>(
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest,
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const request = run(store);
        let result!: T;
        request.onsuccess = () => {
          result = request.result as T;
        };
        request.onerror = () => reject(request.error);
        tx.oncomplete = () => {
          db.close();
          resolve(result);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

export async function clearStore(storeName: string): Promise<void> {
  await withStore(storeName, 'readwrite', (store) => store.clear());
}
