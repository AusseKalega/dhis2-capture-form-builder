import { runMigrations } from './schemaMigrations';
const isBrowser = () => typeof window !== 'undefined';
export const createLocalStorageAdapter = (key = 'captureFormBuilder.schema') => ({
  async load() {
    if (!isBrowser() || !window.localStorage) {
      return null;
    }
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  },
  async save(schema) {
    if (!isBrowser() || !window.localStorage) {
      return;
    }
    window.localStorage.setItem(key, JSON.stringify(schema));
  },
  async clear() {
    if (!isBrowser() || !window.localStorage) {
      return;
    }
    window.localStorage.removeItem(key);
  }
});
export const createIndexedDbAdapter = ({
  dbName = 'CaptureFormBuilder',
  storeName = 'schema',
  key = 'active',
  version = 1
} = {}) => {
  const openDb = () => new Promise((resolve, reject) => {
    if (!isBrowser() || !window.indexedDB) {
      reject(new Error('IndexedDB not available in this environment.'));
      return;
    }
    const request = window.indexedDB.open(dbName, version);
    request.onerror = () => {
      var _request$error;
      return reject((_request$error = request.error) !== null && _request$error !== void 0 ? _request$error : new Error('Failed to open IndexedDB.'));
    };
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(storeName)) {
        db.createObjectStore(storeName);
      }
    };
  });
  const withStore = async (mode, handler) => {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      handler(store).then(resolve).catch(reject);
      tx.oncomplete = () => db.close();
      tx.onerror = () => {
        var _tx$error;
        return reject((_tx$error = tx.error) !== null && _tx$error !== void 0 ? _tx$error : new Error('IndexedDB transaction failed.'));
      };
    });
  };
  return {
    async load() {
      try {
        return await withStore('readonly', store => new Promise((resolve, reject) => {
          const request = store.get(key);
          request.onsuccess = () => {
            var _ref;
            return resolve((_ref = request.result) !== null && _ref !== void 0 ? _ref : null);
          };
          request.onerror = () => {
            var _request$error2;
            return reject((_request$error2 = request.error) !== null && _request$error2 !== void 0 ? _request$error2 : new Error('Failed to load schema from IndexedDB.'));
          };
        }));
      } catch (error) {
        console.error('IndexedDB load error', error);
        return null;
      }
    },
    async save(schema) {
      await withStore('readwrite', store => new Promise((resolve, reject) => {
        const request = store.put(schema, key);
        request.onsuccess = () => resolve();
        request.onerror = () => {
          var _request$error3;
          return reject((_request$error3 = request.error) !== null && _request$error3 !== void 0 ? _request$error3 : new Error('Failed to save schema to IndexedDB.'));
        };
      }));
    },
    async clear() {
      await withStore('readwrite', store => new Promise((resolve, reject) => {
        const request = store.delete(key);
        request.onsuccess = () => resolve();
        request.onerror = () => {
          var _request$error4;
          return reject((_request$error4 = request.error) !== null && _request$error4 !== void 0 ? _request$error4 : new Error('Failed to clear schema from IndexedDB.'));
        };
      }));
    }
  };
};
export const loadPersistedSchema = async (adapter, runMigrationsOnLoad = true) => {
  const persisted = await adapter.load();
  if (!persisted) {
    return null;
  }
  if (!runMigrationsOnLoad) {
    return persisted;
  }
  const {
    schema
  } = runMigrations(persisted);
  return schema;
};