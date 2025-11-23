import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createSchemaStore, schemaActions } from './schemaStore';
import { loadPersistedSchema } from './schemaPersistence';
import { createEmptySchema } from './schemaFactory';
const SchemaContext = /*#__PURE__*/createContext(null);
const useStableStore = initialState => {
  const storeRef = useRef(null);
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
  runMigrationsOnLoad = true
}) => {
  const store = useStableStore(initialState);
  const [state, setState] = useState(store.getState());
  useEffect(() => store.subscribe(() => setState(store.getState())), [store]);
  useEffect(() => {
    let isMounted = true;
    const initializeSchema = async () => {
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
        persistenceAdapter.save(currentState.activeSchema).then(() => store.dispatch(schemaActions.markClean())).catch(err => console.error('Failed to persist schema', err));
      }
    };
    let timeoutId = null;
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
  const value = useMemo(() => ({
    store,
    state
  }), [state, store]);
  return /*#__PURE__*/React.createElement(SchemaContext.Provider, {
    value: value
  }, children);
};
const useSchemaContext = () => {
  const context = useContext(SchemaContext);
  if (!context) {
    throw new Error('useSchemaContext must be used within a SchemaProvider');
  }
  return context;
};
export const useSchemaState = () => useSchemaContext().state;
export const useSchemaDispatch = () => useSchemaContext().store.dispatch;
export const useSchemaSelector = selector => {
  const {
    state
  } = useSchemaContext();
  return useMemo(() => selector(state), [selector, state]);
};
export const useSchemaStore = () => useSchemaContext().store;