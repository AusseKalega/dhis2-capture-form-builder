import { FormSchema } from './schemaTypes';
import { runMigrations } from './schemaMigrations';

export interface SchemaPersistenceAdapter {
    load: () => Promise<FormSchema | null>;
    save: (schema: FormSchema) => Promise<void>;
    clear: () => Promise<void>;
}

export interface PersistenceLoadResult {
    schema: FormSchema;
    migrated: boolean;
}

const isBrowser = (): boolean => typeof window !== 'undefined';

export const createLocalStorageAdapter = (key = 'captureFormBuilder.schema'): SchemaPersistenceAdapter => ({
    async load() {
        if (!isBrowser() || !window.localStorage) {
            return null;
        }
        const raw = window.localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as FormSchema) : null;
    },
    async save(schema: FormSchema) {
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
    },
});

export interface IndexedDbAdapterOptions {
    dbName?: string;
    storeName?: string;
    key?: string;
    version?: number;
}

export const createIndexedDbAdapter = ({
    dbName = 'CaptureFormBuilder',
    storeName = 'schema',
    key = 'active',
    version = 1,
}: IndexedDbAdapterOptions = {}): SchemaPersistenceAdapter => {
    const openDb = (): Promise<IDBDatabase> =>
        new Promise((resolve, reject) => {
            if (!isBrowser() || !window.indexedDB) {
                reject(new Error('IndexedDB not available in this environment.'));
                return;
            }
            const request = window.indexedDB.open(dbName, version);
            request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'));
            request.onsuccess = () => resolve(request.result);
            request.onupgradeneeded = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains(storeName)) {
                    db.createObjectStore(storeName);
                }
            };
        });

    const withStore = async <T>(mode: IDBTransactionMode, handler: (store: IDBObjectStore) => Promise<T>): Promise<T> => {
        const db = await openDb();
        return new Promise<T>((resolve, reject) => {
            const tx = db.transaction(storeName, mode);
            const store = tx.objectStore(storeName);
            handler(store)
                .then(resolve)
                .catch(reject);
            tx.oncomplete = () => db.close();
            tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed.'));
        });
    };

    return {
        async load() {
            try {
                return await withStore('readonly', (store) =>
                    new Promise<FormSchema | null>((resolve, reject) => {
                        const request = store.get(key);
                        request.onsuccess = () => resolve((request.result as FormSchema) ?? null);
                        request.onerror = () => reject(request.error ?? new Error('Failed to load schema from IndexedDB.'));
                    })
                );
            } catch (error) {
                console.error('IndexedDB load error', error);
                return null;
            }
        },
        async save(schema) {
            await withStore('readwrite', (store) =>
                new Promise<void>((resolve, reject) => {
                    const request = store.put(schema, key);
                    request.onsuccess = () => resolve();
                    request.onerror = () => reject(request.error ?? new Error('Failed to save schema to IndexedDB.'));
                })
            );
        },
        async clear() {
            await withStore('readwrite', (store) =>
                new Promise<void>((resolve, reject) => {
                    const request = store.delete(key);
                    request.onsuccess = () => resolve();
                    request.onerror = () => reject(request.error ?? new Error('Failed to clear schema from IndexedDB.'));
                })
            );
        },
    };
};

export const loadPersistedSchema = async (
    adapter: SchemaPersistenceAdapter,
    runMigrationsOnLoad = true
): Promise<FormSchema | null> => {
    const persisted = await adapter.load();
    if (!persisted) {
        return null;
    }
    if (!runMigrationsOnLoad) {
        return persisted;
    }
    const { schema } = runMigrations(persisted);
    return schema;
};
