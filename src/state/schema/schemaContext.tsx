import React, {
    ReactElement,
    ReactNode,
    createContext,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { SchemaStore, SchemaAction, createSchemaStore, schemaActions } from './schemaStore';
import { FormSchema, SchemaState } from './schemaTypes';
import { SchemaPersistenceAdapter, loadPersistedSchema } from './schemaPersistence';
import { createEmptySchema } from './schemaFactory';

export interface SchemaProviderProps {
    children: ReactNode;
    initialSchema?: FormSchema | null;
    initialState?: Partial<SchemaState>;
    persistenceAdapter?: SchemaPersistenceAdapter;
    autosaveDelayMs?: number;
    runMigrationsOnLoad?: boolean;
}

interface SchemaContextValue {
    store: SchemaStore;
    state: SchemaState;
}

const SchemaContext = createContext<SchemaContextValue | null>(null);

const useStableStore = (initialState?: Partial<SchemaState>): SchemaStore => {
    const storeRef = useRef<SchemaStore | null>(null);
    if (!storeRef.current) {
        storeRef.current = createSchemaStore(initialState);
    }
    return storeRef.current;
};

export const SchemaProvider = ({
    children,
    initialSchema,
    initialState,
    persistenceAdapter,
    autosaveDelayMs = 600,
    runMigrationsOnLoad = true,
}: SchemaProviderProps): ReactElement => {
    const store = useStableStore(initialState);
    const [state, setState] = useState<SchemaState>(store.getState());

    useEffect(() => store.subscribe(() => setState(store.getState())), [store]);

    useEffect(() => {
        let isMounted = true;

        const initializeSchema = async (): Promise<void> => {
            if (initialSchema) {
                store.dispatch(schemaActions.initialize(initialSchema, undefined, runMigrationsOnLoad));
                return;
            }

            if (persistenceAdapter) {
                try {
                    const persisted = await loadPersistedSchema(persistenceAdapter, runMigrationsOnLoad);
                    if (!isMounted) {
                        return;
                    }
                    if (persisted) {
                        store.dispatch(schemaActions.initialize(persisted, undefined, false));
                        return;
                    }
                } catch (err) {
                    console.error('Failed to load persisted schema', err);
                }
            }

            store.dispatch(schemaActions.initialize(createEmptySchema(), undefined, false));
        };

        void initializeSchema();

        return () => {
            isMounted = false;
        };
    }, [initialSchema, persistenceAdapter, runMigrationsOnLoad, store]);

    useEffect(() => {
        if (!persistenceAdapter) {
            return undefined;
        }

        const save = () => {
            const currentState = store.getState();
            if (!currentState.isDirty || !currentState.activeSchema) {
                return;
            }
            if (currentState.activeSchema) {
                persistenceAdapter
                    .save(currentState.activeSchema)
                    .then(() => store.dispatch(schemaActions.markClean()))
                    .catch((err: unknown) => console.error('Failed to persist schema', err));
            }
        };

        let timeoutId: ReturnType<typeof setTimeout> | null = null;
        const unsubscribe = store.subscribe(() => {
            if (timeoutId) {
                clearTimeout(timeoutId);
            }
            timeoutId = setTimeout(save, autosaveDelayMs);
        });

        return () => {
            if (timeoutId) {
                clearTimeout(timeoutId);
            }
            unsubscribe();
        };
    }, [autosaveDelayMs, persistenceAdapter, store]);

    const value = useMemo<SchemaContextValue>(() => ({ store, state }), [state, store]);

    return <SchemaContext.Provider value={value}>{children}</SchemaContext.Provider>;
};

const useSchemaContext = (): SchemaContextValue => {
    const context = useContext(SchemaContext);
    if (!context) {
        throw new Error('useSchemaContext must be used within a SchemaProvider');
    }
    return context;
};

export const useSchemaState = (): SchemaState => useSchemaContext().state;

export const useSchemaDispatch = (): ((action: SchemaAction) => void) => useSchemaContext().store.dispatch;

export const useSchemaSelector = <T,>(selector: (state: SchemaState) => T): T => {
    const { state } = useSchemaContext();
    return useMemo(() => selector(state), [selector, state]);
};

export const useSchemaStore = (): SchemaStore => useSchemaContext().store;
