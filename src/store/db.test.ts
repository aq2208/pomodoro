import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  DB_NAME,
  SETTINGS_STORE,
  TRACKING_META_STORE,
  TASKS_STORE,
  SESSION_HISTORY_STORE,
  openDatabase,
  withStore,
} from './db';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

describe('openDatabase', () => {
  it('creates all four object stores on first open', async () => {
    const db = await openDatabase();
    expect(db.name).toBe(DB_NAME);
    expect(db.objectStoreNames.contains(SETTINGS_STORE)).toBe(true);
    expect(db.objectStoreNames.contains(TRACKING_META_STORE)).toBe(true);
    expect(db.objectStoreNames.contains(TASKS_STORE)).toBe(true);
    expect(db.objectStoreNames.contains(SESSION_HISTORY_STORE)).toBe(true);
    db.close();
  });
});

describe('withStore', () => {
  it('writes and reads back a value in a keyed store', async () => {
    await withStore(SETTINGS_STORE, 'readwrite', (store) =>
      store.put({ hello: 'world' }, 'greeting'),
    );
    const result = await withStore<{ hello: string }>(SETTINGS_STORE, 'readonly', (store) =>
      store.get('greeting'),
    );
    expect(result).toEqual({ hello: 'world' });
  });

  it('rejects when the operation fails', async () => {
    await withStore(TASKS_STORE, 'readwrite', (store) =>
      store.add({ id: 'a', name: 'A', archived: false }),
    );
    await expect(
      withStore(TASKS_STORE, 'readwrite', (store) =>
        store.add({ id: 'a', name: 'A duplicate', archived: false }),
      ),
    ).rejects.toBeTruthy();
  });
});
