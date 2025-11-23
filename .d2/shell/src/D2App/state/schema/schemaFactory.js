export const createEmptySchema = (overrides = {}) => {
  var _overrides$id, _overrides$name, _overrides$version, _overrides$rootNodeId, _overrides$nodes, _overrides$createdAt, _overrides$createdBy, _overrides$updatedAt, _overrides$updatedBy, _overrides$metadata, _overrides$programRef, _overrides$orgUnitSco;
  const now = new Date().toISOString();
  return {
    id: (_overrides$id = overrides.id) !== null && _overrides$id !== void 0 ? _overrides$id : `schema-${Date.now()}`,
    name: (_overrides$name = overrides.name) !== null && _overrides$name !== void 0 ? _overrides$name : 'Untitled Capture Form',
    version: (_overrides$version = overrides.version) !== null && _overrides$version !== void 0 ? _overrides$version : 3,
    description: overrides.description,
    rootNodeIds: (_overrides$rootNodeId = overrides.rootNodeIds) !== null && _overrides$rootNodeId !== void 0 ? _overrides$rootNodeId : [],
    nodes: (_overrides$nodes = overrides.nodes) !== null && _overrides$nodes !== void 0 ? _overrides$nodes : {},
    createdAt: (_overrides$createdAt = overrides.createdAt) !== null && _overrides$createdAt !== void 0 ? _overrides$createdAt : now,
    createdBy: (_overrides$createdBy = overrides.createdBy) !== null && _overrides$createdBy !== void 0 ? _overrides$createdBy : 'system',
    updatedAt: (_overrides$updatedAt = overrides.updatedAt) !== null && _overrides$updatedAt !== void 0 ? _overrides$updatedAt : now,
    updatedBy: (_overrides$updatedBy = overrides.updatedBy) !== null && _overrides$updatedBy !== void 0 ? _overrides$updatedBy : 'system',
    metadata: (_overrides$metadata = overrides.metadata) !== null && _overrides$metadata !== void 0 ? _overrides$metadata : {},
    programRef: (_overrides$programRef = overrides.programRef) !== null && _overrides$programRef !== void 0 ? _overrides$programRef : null,
    orgUnitScope: (_overrides$orgUnitSco = overrides.orgUnitScope) !== null && _overrides$orgUnitSco !== void 0 ? _overrides$orgUnitSco : {
      levelIds: [],
      orgUnits: []
    }
  };
};