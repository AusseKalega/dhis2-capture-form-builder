import { runMigrations } from './schemaMigrations';
const HISTORY_LIMIT = 25;
const cloneSchema = schema => schema ? JSON.parse(JSON.stringify(schema)) : null;
const initialState = {
  activeSchema: null,
  past: [],
  future: [],
  snapshots: [],
  migrationVersion: 0,
  isDirty: false,
  loading: false,
  error: undefined
};
const pushHistory = (past, entry) => {
  const next = [...past, entry];
  if (next.length > HISTORY_LIMIT) {
    next.shift();
  }
  return next;
};
const detachNode = (schema, nodeId) => {
  const rootIdx = schema.rootNodeIds.indexOf(nodeId);
  if (rootIdx !== -1) {
    schema.rootNodeIds.splice(rootIdx, 1);
    return;
  }
  Object.values(schema.nodes).forEach(node => {
    if (node.type === 'container') {
      const children = node.children;
      const idx = children.indexOf(nodeId);
      if (idx !== -1) {
        children.splice(idx, 1);
      }
    }
    if (node.type === 'repeat') {
      const repeatChildIds = node.childIds;
      const idx = repeatChildIds.indexOf(nodeId);
      if (idx !== -1) {
        repeatChildIds.splice(idx, 1);
      }
    }
  });
};
const attachNode = (schema, nodeId, parentId, position) => {
  if (!parentId) {
    const targetIndex = position !== null && position !== void 0 ? position : schema.rootNodeIds.length;
    schema.rootNodeIds.splice(Math.max(0, Math.min(targetIndex, schema.rootNodeIds.length)), 0, nodeId);
    return;
  }
  const parent = schema.nodes[parentId];
  if (!parent) {
    return;
  }
  if (parent.type === 'container') {
    const children = parent.children;
    const targetIndex = position !== null && position !== void 0 ? position : children.length;
    children.splice(Math.max(0, Math.min(targetIndex, children.length)), 0, nodeId);
  }
  if (parent.type === 'repeat') {
    const childIds = parent.childIds;
    const targetIndex = position !== null && position !== void 0 ? position : childIds.length;
    childIds.splice(Math.max(0, Math.min(targetIndex, childIds.length)), 0, nodeId);
  }
};
const reducer = (state, action) => {
  switch (action.type) {
    case 'schema/initialize':
      {
        var _migrated$version;
        const schemaCopy = cloneSchema(action.payload.schema);
        const migrated = action.payload.runMigration ? runMigrations(schemaCopy).schema : schemaCopy;
        return {
          ...initialState,
          activeSchema: migrated,
          migrationVersion: (_migrated$version = migrated === null || migrated === void 0 ? void 0 : migrated.version) !== null && _migrated$version !== void 0 ? _migrated$version : 0
        };
      }
    case 'schema/addNode':
      {
        var _action$payload$meta$, _action$payload$meta, _action$payload$meta2;
        if (!state.activeSchema) {
          return state;
        }
        const nextSchema = cloneSchema(state.activeSchema);
        nextSchema.nodes[action.payload.node.id] = action.payload.node;
        attachNode(nextSchema, action.payload.node.id, action.payload.parentId, action.payload.position);
        const history = {
          schema: state.activeSchema,
          timestamp: new Date().toISOString(),
          message: (_action$payload$meta$ = (_action$payload$meta = action.payload.meta) === null || _action$payload$meta === void 0 ? void 0 : _action$payload$meta.message) !== null && _action$payload$meta$ !== void 0 ? _action$payload$meta$ : 'Node added',
          userId: (_action$payload$meta2 = action.payload.meta) === null || _action$payload$meta2 === void 0 ? void 0 : _action$payload$meta2.userId
        };
        return {
          ...state,
          activeSchema: nextSchema,
          past: pushHistory(state.past, history),
          future: [],
          isDirty: true
        };
      }
    case 'schema/updateNode':
      {
        var _action$payload$meta$2, _action$payload$meta3, _action$payload$meta4;
        if (!state.activeSchema) {
          return state;
        }
        const existing = state.activeSchema.nodes[action.payload.nodeId];
        if (!existing) {
          return state;
        }
        const nextSchema = cloneSchema(state.activeSchema);
        nextSchema.nodes[action.payload.nodeId] = {
          ...existing,
          ...action.payload.changes
        };
        const history = {
          schema: state.activeSchema,
          timestamp: new Date().toISOString(),
          message: (_action$payload$meta$2 = (_action$payload$meta3 = action.payload.meta) === null || _action$payload$meta3 === void 0 ? void 0 : _action$payload$meta3.message) !== null && _action$payload$meta$2 !== void 0 ? _action$payload$meta$2 : 'Node updated',
          userId: (_action$payload$meta4 = action.payload.meta) === null || _action$payload$meta4 === void 0 ? void 0 : _action$payload$meta4.userId
        };
        return {
          ...state,
          activeSchema: nextSchema,
          past: pushHistory(state.past, history),
          future: [],
          isDirty: true
        };
      }
    case 'schema/removeNode':
      {
        var _action$payload$meta$3, _action$payload$meta5, _action$payload$meta6;
        if (!state.activeSchema || !state.activeSchema.nodes[action.payload.nodeId]) {
          return state;
        }
        const nextSchema = cloneSchema(state.activeSchema);
        delete nextSchema.nodes[action.payload.nodeId];
        detachNode(nextSchema, action.payload.nodeId);
        const history = {
          schema: state.activeSchema,
          timestamp: new Date().toISOString(),
          message: (_action$payload$meta$3 = (_action$payload$meta5 = action.payload.meta) === null || _action$payload$meta5 === void 0 ? void 0 : _action$payload$meta5.message) !== null && _action$payload$meta$3 !== void 0 ? _action$payload$meta$3 : 'Node removed',
          userId: (_action$payload$meta6 = action.payload.meta) === null || _action$payload$meta6 === void 0 ? void 0 : _action$payload$meta6.userId
        };
        return {
          ...state,
          activeSchema: nextSchema,
          past: pushHistory(state.past, history),
          future: [],
          isDirty: true
        };
      }
    case 'schema/reorderChildren':
      {
        var _nextSchema$nodes$act, _action$payload$meta$4, _action$payload$meta7, _action$payload$meta8;
        if (!state.activeSchema) {
          return state;
        }
        const nextSchema = cloneSchema(state.activeSchema);
        const list = action.payload.parentId ? (_nextSchema$nodes$act = nextSchema.nodes[action.payload.parentId]) === null || _nextSchema$nodes$act === void 0 ? void 0 : _nextSchema$nodes$act.children : nextSchema.rootNodeIds;
        if (!Array.isArray(list) || list.length === 0) {
          return state;
        }
        const fromIndex = Math.max(0, Math.min(action.payload.fromIndex, list.length - 1));
        const toIndex = Math.max(0, Math.min(action.payload.toIndex, list.length - 1));
        const [moved] = list.splice(fromIndex, 1);
        list.splice(toIndex, 0, moved);
        const history = {
          schema: state.activeSchema,
          timestamp: new Date().toISOString(),
          message: (_action$payload$meta$4 = (_action$payload$meta7 = action.payload.meta) === null || _action$payload$meta7 === void 0 ? void 0 : _action$payload$meta7.message) !== null && _action$payload$meta$4 !== void 0 ? _action$payload$meta$4 : 'Children reordered',
          userId: (_action$payload$meta8 = action.payload.meta) === null || _action$payload$meta8 === void 0 ? void 0 : _action$payload$meta8.userId
        };
        return {
          ...state,
          activeSchema: nextSchema,
          past: pushHistory(state.past, history),
          future: [],
          isDirty: true
        };
      }
    case 'schema/updateForm':
      {
        var _action$payload$meta$5, _action$payload$meta9, _action$payload$meta0;
        if (!state.activeSchema) {
          return state;
        }
        const base = cloneSchema(state.activeSchema);
        const nextSchema = {
          ...base,
          ...action.payload.changes,
          nodes: base.nodes,
          rootNodeIds: [...base.rootNodeIds]
        };
        if (action.payload.changes.nodes || action.payload.changes.rootNodeIds) {
          console.warn('schema/updateForm should not directly replace nodes/rootNodeIds. Ignoring provided values.');
        }
        const history = {
          schema: state.activeSchema,
          timestamp: new Date().toISOString(),
          message: (_action$payload$meta$5 = (_action$payload$meta9 = action.payload.meta) === null || _action$payload$meta9 === void 0 ? void 0 : _action$payload$meta9.message) !== null && _action$payload$meta$5 !== void 0 ? _action$payload$meta$5 : 'Form metadata updated',
          userId: (_action$payload$meta0 = action.payload.meta) === null || _action$payload$meta0 === void 0 ? void 0 : _action$payload$meta0.userId
        };
        return {
          ...state,
          activeSchema: nextSchema,
          past: pushHistory(state.past, history),
          future: [],
          isDirty: true
        };
      }
    case 'schema/createSnapshot':
      {
        var _action$payload$meta1;
        if (!state.activeSchema) {
          return state;
        }
        const snapshot = {
          id: `${state.activeSchema.id}-${Date.now()}`,
          label: action.payload.label,
          schema: cloneSchema(state.activeSchema),
          createdAt: new Date().toISOString(),
          createdBy: (_action$payload$meta1 = action.payload.meta) === null || _action$payload$meta1 === void 0 ? void 0 : _action$payload$meta1.userId
        };
        return {
          ...state,
          snapshots: [...state.snapshots, snapshot]
        };
      }
    case 'schema/loadSnapshot':
      {
        var _action$payload$meta$6, _action$payload$meta10, _action$payload$meta11;
        const snapshot = state.snapshots.find(snap => snap.id === action.payload.snapshotId);
        if (!snapshot) {
          return state;
        }
        const history = state.activeSchema ? {
          schema: state.activeSchema,
          timestamp: new Date().toISOString(),
          message: (_action$payload$meta$6 = (_action$payload$meta10 = action.payload.meta) === null || _action$payload$meta10 === void 0 ? void 0 : _action$payload$meta10.message) !== null && _action$payload$meta$6 !== void 0 ? _action$payload$meta$6 : 'Snapshot loaded',
          userId: (_action$payload$meta11 = action.payload.meta) === null || _action$payload$meta11 === void 0 ? void 0 : _action$payload$meta11.userId
        } : null;
        return {
          ...state,
          activeSchema: cloneSchema(snapshot.schema),
          past: history ? pushHistory(state.past, history) : state.past,
          future: [],
          isDirty: true
        };
      }
    case 'schema/undo':
      {
        if (!state.past.length) {
          return state;
        }
        const previous = state.past[state.past.length - 1];
        const newPast = state.past.slice(0, -1);
        const futureEntry = state.activeSchema ? {
          schema: state.activeSchema,
          timestamp: new Date().toISOString(),
          message: 'Undo checkpoint'
        } : null;
        const limitedFuture = futureEntry ? [futureEntry, ...state.future].slice(0, HISTORY_LIMIT) : state.future;
        return {
          ...state,
          activeSchema: cloneSchema(previous.schema),
          past: newPast,
          future: limitedFuture,
          isDirty: true
        };
      }
    case 'schema/redo':
      {
        if (!state.future.length) {
          return state;
        }
        const [next, ...rest] = state.future;
        const pastEntry = state.activeSchema ? {
          schema: state.activeSchema,
          timestamp: new Date().toISOString(),
          message: 'Redo checkpoint'
        } : null;
        return {
          ...state,
          activeSchema: cloneSchema(next.schema),
          past: pastEntry ? pushHistory(state.past, pastEntry) : state.past,
          future: rest,
          isDirty: true
        };
      }
    case 'schema/clearError':
      return {
        ...state,
        error: undefined
      };
    case 'schema/setError':
      return {
        ...state,
        error: action.payload
      };
    case 'schema/setLoading':
      return {
        ...state,
        loading: action.payload
      };
    case 'schema/markClean':
      return {
        ...state,
        isDirty: false
      };
    default:
      return state;
  }
};
export const createSchemaStore = preloaded => {
  let state = {
    ...initialState,
    ...preloaded
  };
  const listeners = new Set();
  const getState = () => state;
  const dispatch = action => {
    state = reducer(state, action);
    listeners.forEach(listener => listener());
  };
  const subscribe = listener => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    getState,
    dispatch,
    subscribe
  };
};
export const schemaActions = {
  initialize: (schema, meta, runMigration = true) => ({
    type: 'schema/initialize',
    payload: {
      schema,
      meta,
      runMigration
    }
  }),
  addNode: (node, parentId, position, meta) => ({
    type: 'schema/addNode',
    payload: {
      node,
      parentId,
      position,
      meta
    }
  }),
  updateNode: (nodeId, changes, meta) => ({
    type: 'schema/updateNode',
    payload: {
      nodeId,
      changes,
      meta
    }
  }),
  removeNode: (nodeId, meta) => ({
    type: 'schema/removeNode',
    payload: {
      nodeId,
      meta
    }
  }),
  reorderChildren: (parentId, fromIndex, toIndex, meta) => ({
    type: 'schema/reorderChildren',
    payload: {
      parentId,
      fromIndex,
      toIndex,
      meta
    }
  }),
  updateForm: (changes, meta) => ({
    type: 'schema/updateForm',
    payload: {
      changes,
      meta
    }
  }),
  createSnapshot: (label, meta) => ({
    type: 'schema/createSnapshot',
    payload: {
      label,
      meta
    }
  }),
  loadSnapshot: (snapshotId, meta) => ({
    type: 'schema/loadSnapshot',
    payload: {
      snapshotId,
      meta
    }
  }),
  undo: () => ({
    type: 'schema/undo'
  }),
  redo: () => ({
    type: 'schema/redo'
  }),
  clearError: () => ({
    type: 'schema/clearError'
  }),
  setLoading: loading => ({
    type: 'schema/setLoading',
    payload: loading
  }),
  setError: message => ({
    type: 'schema/setError',
    payload: message
  }),
  markClean: () => ({
    type: 'schema/markClean'
  })
};
export const selectSchemaState = state => state;
export const selectActiveSchema = state => state.activeSchema;
export const selectNodeMap = state => {
  var _state$activeSchema$n, _state$activeSchema;
  return (_state$activeSchema$n = (_state$activeSchema = state.activeSchema) === null || _state$activeSchema === void 0 ? void 0 : _state$activeSchema.nodes) !== null && _state$activeSchema$n !== void 0 ? _state$activeSchema$n : {};
};
export const selectNodeById = (state, nodeId) => selectNodeMap(state)[nodeId];
export const selectRootNodeIds = state => {
  var _state$activeSchema$r, _state$activeSchema2;
  return (_state$activeSchema$r = (_state$activeSchema2 = state.activeSchema) === null || _state$activeSchema2 === void 0 ? void 0 : _state$activeSchema2.rootNodeIds) !== null && _state$activeSchema$r !== void 0 ? _state$activeSchema$r : [];
};
export const selectSnapshots = state => state.snapshots;
export const selectCanUndo = state => state.past.length > 0;
export const selectCanRedo = state => state.future.length > 0;
export const selectIsDirty = state => state.isDirty;