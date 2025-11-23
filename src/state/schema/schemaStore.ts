import {
    FormNode,
    FormSchema,
    SchemaHistoryEntry,
    SchemaSnapshot,
    SchemaState,
} from './schemaTypes';
import { runMigrations } from './schemaMigrations';

const HISTORY_LIMIT = 25;

type HistoryMeta = { message?: string; userId?: string };

export type SchemaAction =
    | { type: 'schema/initialize'; payload: { schema: FormSchema; meta?: HistoryMeta; runMigration?: boolean } }
    | { type: 'schema/addNode'; payload: { node: FormNode; parentId?: string; position?: number; meta?: HistoryMeta } }
    | { type: 'schema/updateNode'; payload: { nodeId: string; changes: Partial<FormNode>; meta?: HistoryMeta } }
    | { type: 'schema/removeNode'; payload: { nodeId: string; meta?: HistoryMeta } }
    | { type: 'schema/reorderChildren'; payload: { parentId: string | null; fromIndex: number; toIndex: number; meta?: HistoryMeta } }
    | { type: 'schema/updateForm'; payload: { changes: Partial<FormSchema>; meta?: HistoryMeta } }
    | { type: 'schema/createSnapshot'; payload: { label: string; meta?: HistoryMeta } }
    | { type: 'schema/loadSnapshot'; payload: { snapshotId: string; meta?: HistoryMeta } }
    | { type: 'schema/undo' }
    | { type: 'schema/redo' }
    | { type: 'schema/clearError' }
    | { type: 'schema/setLoading'; payload: boolean }
    | { type: 'schema/setError'; payload: string }
    | { type: 'schema/markClean' };

export interface SchemaStore {
    getState: () => SchemaState;
    dispatch: (action: SchemaAction) => void;
    subscribe: (listener: () => void) => () => void;
}

const cloneSchema = (schema: FormSchema | null): FormSchema | null =>
    schema ? (JSON.parse(JSON.stringify(schema)) as FormSchema) : null;

const initialState: SchemaState = {
    activeSchema: null,
    past: [],
    future: [],
    snapshots: [],
    migrationVersion: 0,
    isDirty: false,
    loading: false,
    error: undefined,
};

const pushHistory = (past: SchemaHistoryEntry[], entry: SchemaHistoryEntry): SchemaHistoryEntry[] => {
    const next = [...past, entry];
    if (next.length > HISTORY_LIMIT) {
        next.shift();
    }
    return next;
};

const detachNode = (schema: FormSchema, nodeId: string): void => {
    const rootIdx = schema.rootNodeIds.indexOf(nodeId);
    if (rootIdx !== -1) {
        schema.rootNodeIds.splice(rootIdx, 1);
        return;
    }

    Object.values(schema.nodes).forEach((node) => {
        if (node.type === 'container') {
            const children = (node as any).children as string[];
            const idx = children.indexOf(nodeId);
            if (idx !== -1) {
                children.splice(idx, 1);
            }
        }
        if (node.type === 'repeat') {
            const repeatChildIds = (node as any).childIds as string[];
            const idx = repeatChildIds.indexOf(nodeId);
            if (idx !== -1) {
                repeatChildIds.splice(idx, 1);
            }
        }
    });
};

const attachNode = (
    schema: FormSchema,
    nodeId: string,
    parentId?: string,
    position?: number
): void => {
    if (!parentId) {
        const targetIndex = position ?? schema.rootNodeIds.length;
        schema.rootNodeIds.splice(Math.max(0, Math.min(targetIndex, schema.rootNodeIds.length)), 0, nodeId);
        return;
    }

    const parent = schema.nodes[parentId];
    if (!parent) {
        return;
    }

    if (parent.type === 'container') {
        const children = (parent as any).children as string[];
        const targetIndex = position ?? children.length;
        children.splice(Math.max(0, Math.min(targetIndex, children.length)), 0, nodeId);
    }

    if (parent.type === 'repeat') {
        const childIds = (parent as any).childIds as string[];
        const targetIndex = position ?? childIds.length;
        childIds.splice(Math.max(0, Math.min(targetIndex, childIds.length)), 0, nodeId);
    }
};

const reducer = (state: SchemaState, action: SchemaAction): SchemaState => {
    switch (action.type) {
        case 'schema/initialize': {
            const schemaCopy = cloneSchema(action.payload.schema);
            const migrated = action.payload.runMigration ? runMigrations(schemaCopy!).schema : schemaCopy;
            return {
                ...initialState,
                activeSchema: migrated,
                migrationVersion: migrated?.version ?? 0,
            };
        }
        case 'schema/addNode': {
            if (!state.activeSchema) {
                return state;
            }
            const nextSchema = cloneSchema(state.activeSchema)!;
            nextSchema.nodes[action.payload.node.id] = action.payload.node;
            attachNode(nextSchema, action.payload.node.id, action.payload.parentId, action.payload.position);
            const history: SchemaHistoryEntry = {
                schema: state.activeSchema,
                timestamp: new Date().toISOString(),
                message: action.payload.meta?.message ?? 'Node added',
                userId: action.payload.meta?.userId,
            };
            return {
                ...state,
                activeSchema: nextSchema,
                past: pushHistory(state.past, history),
                future: [],
                isDirty: true,
            };
        }
        case 'schema/updateNode': {
            if (!state.activeSchema) {
                return state;
            }
            const existing = state.activeSchema.nodes[action.payload.nodeId];
            if (!existing) {
                return state;
            }
            const nextSchema = cloneSchema(state.activeSchema)!;
            nextSchema.nodes[action.payload.nodeId] = { ...existing, ...action.payload.changes } as FormNode;
            const history: SchemaHistoryEntry = {
                schema: state.activeSchema,
                timestamp: new Date().toISOString(),
                message: action.payload.meta?.message ?? 'Node updated',
                userId: action.payload.meta?.userId,
            };
            return {
                ...state,
                activeSchema: nextSchema,
                past: pushHistory(state.past, history),
                future: [],
                isDirty: true,
            };
        }
        case 'schema/removeNode': {
            if (!state.activeSchema || !state.activeSchema.nodes[action.payload.nodeId]) {
                return state;
            }
            const nextSchema = cloneSchema(state.activeSchema)!;
            delete nextSchema.nodes[action.payload.nodeId];
            detachNode(nextSchema, action.payload.nodeId);
            const history: SchemaHistoryEntry = {
                schema: state.activeSchema,
                timestamp: new Date().toISOString(),
                message: action.payload.meta?.message ?? 'Node removed',
                userId: action.payload.meta?.userId,
            };
            return {
                ...state,
                activeSchema: nextSchema,
                past: pushHistory(state.past, history),
                future: [],
                isDirty: true,
            };
        }
        case 'schema/reorderChildren': {
            if (!state.activeSchema) {
                return state;
            }
            const nextSchema = cloneSchema(state.activeSchema)!;
            const list = action.payload.parentId
                ? ((nextSchema.nodes[action.payload.parentId] as any)?.children as string[])
                : nextSchema.rootNodeIds;
            if (!Array.isArray(list) || list.length === 0) {
                return state;
            }
            const fromIndex = Math.max(0, Math.min(action.payload.fromIndex, list.length - 1));
            const toIndex = Math.max(0, Math.min(action.payload.toIndex, list.length - 1));
            const [moved] = list.splice(fromIndex, 1);
            list.splice(toIndex, 0, moved);
            const history: SchemaHistoryEntry = {
                schema: state.activeSchema,
                timestamp: new Date().toISOString(),
                message: action.payload.meta?.message ?? 'Children reordered',
                userId: action.payload.meta?.userId,
            };
            return {
                ...state,
                activeSchema: nextSchema,
                past: pushHistory(state.past, history),
                future: [],
                isDirty: true,
            };
        }
        case 'schema/updateForm': {
            if (!state.activeSchema) {
                return state;
            }
            const base = cloneSchema(state.activeSchema)!;
            const nextSchema = {
                ...base,
                ...action.payload.changes,
                nodes: base.nodes,
                rootNodeIds: [...base.rootNodeIds],
            };
            if (action.payload.changes.nodes || action.payload.changes.rootNodeIds) {
                console.warn('schema/updateForm should not directly replace nodes/rootNodeIds. Ignoring provided values.');
            }
            const history: SchemaHistoryEntry = {
                schema: state.activeSchema,
                timestamp: new Date().toISOString(),
                message: action.payload.meta?.message ?? 'Form metadata updated',
                userId: action.payload.meta?.userId,
            };
            return {
                ...state,
                activeSchema: nextSchema,
                past: pushHistory(state.past, history),
                future: [],
                isDirty: true,
            };
        }
        case 'schema/createSnapshot': {
            if (!state.activeSchema) {
                return state;
            }
            const snapshot: SchemaSnapshot = {
                id: `${state.activeSchema.id}-${Date.now()}`,
                label: action.payload.label,
                schema: cloneSchema(state.activeSchema)!,
                createdAt: new Date().toISOString(),
                createdBy: action.payload.meta?.userId,
            };
            return {
                ...state,
                snapshots: [...state.snapshots, snapshot],
            };
        }
        case 'schema/loadSnapshot': {
            const snapshot = state.snapshots.find((snap) => snap.id === action.payload.snapshotId);
            if (!snapshot) {
                return state;
            }
            const history: SchemaHistoryEntry | null = state.activeSchema
                ? {
                      schema: state.activeSchema,
                      timestamp: new Date().toISOString(),
                      message: action.payload.meta?.message ?? 'Snapshot loaded',
                      userId: action.payload.meta?.userId,
                  }
                : null;
            return {
                ...state,
                activeSchema: cloneSchema(snapshot.schema)!,
                past: history ? pushHistory(state.past, history) : state.past,
                future: [],
                isDirty: true,
            };
        }
        case 'schema/undo': {
            if (!state.past.length) {
                return state;
            }
            const previous = state.past[state.past.length - 1];
            const newPast = state.past.slice(0, -1);
            const futureEntry: SchemaHistoryEntry | null = state.activeSchema
                ? {
                      schema: state.activeSchema,
                      timestamp: new Date().toISOString(),
                      message: 'Undo checkpoint',
                  }
                : null;
            const limitedFuture = futureEntry ? [futureEntry, ...state.future].slice(0, HISTORY_LIMIT) : state.future;
            return {
                ...state,
                activeSchema: cloneSchema(previous.schema)!,
                past: newPast,
                future: limitedFuture,
                isDirty: true,
            };
        }
        case 'schema/redo': {
            if (!state.future.length) {
                return state;
            }
            const [next, ...rest] = state.future;
            const pastEntry: SchemaHistoryEntry | null = state.activeSchema
                ? {
                      schema: state.activeSchema,
                      timestamp: new Date().toISOString(),
                      message: 'Redo checkpoint',
                  }
                : null;
            return {
                ...state,
                activeSchema: cloneSchema(next.schema)!,
                past: pastEntry ? pushHistory(state.past, pastEntry) : state.past,
                future: rest,
                isDirty: true,
            };
        }
        case 'schema/clearError':
            return { ...state, error: undefined };
        case 'schema/setError':
            return { ...state, error: action.payload };
        case 'schema/setLoading':
            return { ...state, loading: action.payload };
        case 'schema/markClean':
            return { ...state, isDirty: false };
        default:
            return state;
    }
};

export const createSchemaStore = (preloaded?: Partial<SchemaState>): SchemaStore => {
    let state: SchemaState = { ...initialState, ...preloaded };
    const listeners = new Set<() => void>();

    const getState = (): SchemaState => state;

    const dispatch = (action: SchemaAction): void => {
        state = reducer(state, action);
        listeners.forEach((listener) => listener());
    };

    const subscribe = (listener: () => void): (() => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
    };

    return { getState, dispatch, subscribe };
};

export const schemaActions = {
    initialize: (schema: FormSchema, meta?: HistoryMeta, runMigration = true): SchemaAction => ({
        type: 'schema/initialize',
        payload: { schema, meta, runMigration },
    }),
    addNode: (node: FormNode, parentId?: string, position?: number, meta?: HistoryMeta): SchemaAction => ({
        type: 'schema/addNode',
        payload: { node, parentId, position, meta },
    }),
    updateNode: (nodeId: string, changes: Partial<FormNode>, meta?: HistoryMeta): SchemaAction => ({
        type: 'schema/updateNode',
        payload: { nodeId, changes, meta },
    }),
    removeNode: (nodeId: string, meta?: HistoryMeta): SchemaAction => ({
        type: 'schema/removeNode',
        payload: { nodeId, meta },
    }),
    reorderChildren: (
        parentId: string | null,
        fromIndex: number,
        toIndex: number,
        meta?: HistoryMeta
    ): SchemaAction => ({
        type: 'schema/reorderChildren',
        payload: { parentId, fromIndex, toIndex, meta },
    }),
    updateForm: (changes: Partial<FormSchema>, meta?: HistoryMeta): SchemaAction => ({
        type: 'schema/updateForm',
        payload: { changes, meta },
    }),
    createSnapshot: (label: string, meta?: HistoryMeta): SchemaAction => ({
        type: 'schema/createSnapshot',
        payload: { label, meta },
    }),
    loadSnapshot: (snapshotId: string, meta?: HistoryMeta): SchemaAction => ({
        type: 'schema/loadSnapshot',
        payload: { snapshotId, meta },
    }),
    undo: (): SchemaAction => ({ type: 'schema/undo' }),
    redo: (): SchemaAction => ({ type: 'schema/redo' }),
    clearError: (): SchemaAction => ({ type: 'schema/clearError' }),
    setLoading: (loading: boolean): SchemaAction => ({ type: 'schema/setLoading', payload: loading }),
    setError: (message: string): SchemaAction => ({ type: 'schema/setError', payload: message }),
    markClean: (): SchemaAction => ({ type: 'schema/markClean' }),
};

export const selectSchemaState = (state: SchemaState): SchemaState => state;
export const selectActiveSchema = (state: SchemaState): FormSchema | null => state.activeSchema;
export const selectNodeMap = (state: SchemaState): Record<string, FormNode> => state.activeSchema?.nodes ?? {};
export const selectNodeById = (state: SchemaState, nodeId: string): FormNode | undefined =>
    selectNodeMap(state)[nodeId];
export const selectRootNodeIds = (state: SchemaState): string[] => state.activeSchema?.rootNodeIds ?? [];
export const selectSnapshots = (state: SchemaState): SchemaSnapshot[] => state.snapshots;
export const selectCanUndo = (state: SchemaState): boolean => state.past.length > 0;
export const selectCanRedo = (state: SchemaState): boolean => state.future.length > 0;
export const selectIsDirty = (state: SchemaState): boolean => state.isDirty;
