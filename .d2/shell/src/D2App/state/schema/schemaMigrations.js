const migrations = [];
const clone = value => JSON.parse(JSON.stringify(value));
export const registerMigration = migration => {
  migrations.push(migration);
};
registerMigration({
  fromVersion: 1,
  toVersion: 2,
  description: 'Track DHIS2 metadata per matrix cell',
  run: schema => {
    const working = clone(schema);
    Object.values(working.nodes).forEach(node => {
      var _matrix$cellValueType, _matrix$cellMappings;
      if (node.type !== 'matrix') {
        return;
      }
      const matrix = node;
      const defaultValueType = (_matrix$cellValueType = matrix.cellValueType) !== null && _matrix$cellValueType !== void 0 ? _matrix$cellValueType : 'TEXT';
      matrix.cellValueType = defaultValueType;
      const existing = (_matrix$cellMappings = matrix.cellMappings) !== null && _matrix$cellMappings !== void 0 ? _matrix$cellMappings : {};
      const upgraded = {};
      Object.entries(existing).forEach(([key, value]) => {
        if (typeof value === 'string') {
          upgraded[key] = {
            valueType: defaultValueType,
            elementId: value
          };
          return;
        }
        if (value && typeof value === 'object') {
          var _partial$valueType;
          const partial = value;
          upgraded[key] = {
            valueType: (_partial$valueType = partial.valueType) !== null && _partial$valueType !== void 0 ? _partial$valueType : defaultValueType,
            elementId: partial.elementId,
            attributeId: partial.attributeId,
            programStageId: partial.programStageId,
            trackedEntityAttributeId: partial.trackedEntityAttributeId
          };
          return;
        }
        upgraded[key] = {
          valueType: defaultValueType
        };
      });
      const expectedKeys = new Set();
      matrix.rows.forEach(row => {
        matrix.columns.forEach(column => {
          const key = `${row.id}:${column.id}`;
          expectedKeys.add(key);
          if (!upgraded[key]) {
            upgraded[key] = {
              valueType: defaultValueType
            };
          }
        });
      });
      Object.keys(upgraded).forEach(key => {
        if (!expectedKeys.has(key)) {
          delete upgraded[key];
        }
      });
      matrix.cellMappings = upgraded;
      matrix.patternTemplate = matrix.patternTemplate || '{rowCode}_{columnCode}';
    });
    return working;
  }
});
registerMigration({
  fromVersion: 2,
  toVersion: 3,
  description: 'Ensure schema captures program/org scope metadata',
  run: schema => {
    const working = clone(schema);
    if (working.programRef === undefined) {
      working.programRef = null;
    }
    if (!working.orgUnitScope) {
      working.orgUnitScope = {
        levelIds: [],
        orgUnits: []
      };
    } else {
      var _working$orgUnitScope, _working$orgUnitScope2;
      working.orgUnitScope.levelIds = (_working$orgUnitScope = working.orgUnitScope.levelIds) !== null && _working$orgUnitScope !== void 0 ? _working$orgUnitScope : [];
      working.orgUnitScope.orgUnits = (_working$orgUnitScope2 = working.orgUnitScope.orgUnits) !== null && _working$orgUnitScope2 !== void 0 ? _working$orgUnitScope2 : [];
    }
    return working;
  }
});
const getOrderedMigrations = () => [...migrations].sort((a, b) => {
  if (a.fromVersion === b.fromVersion) {
    return a.toVersion - b.toVersion;
  }
  return a.fromVersion - b.fromVersion;
});
export const runMigrations = (schema, targetVersion) => {
  var _ref, _ordered$at;
  if (!schema) {
    return {
      schema,
      applied: []
    };
  }
  const ordered = getOrderedMigrations();
  const applied = [];
  let working = clone(schema);
  let currentVersion = working.version;
  const finalTarget = (_ref = targetVersion !== null && targetVersion !== void 0 ? targetVersion : (_ordered$at = ordered.at(-1)) === null || _ordered$at === void 0 ? void 0 : _ordered$at.toVersion) !== null && _ref !== void 0 ? _ref : currentVersion;
  for (const migration of ordered) {
    if (migration.fromVersion !== currentVersion) {
      continue;
    }
    if (migration.toVersion > finalTarget) {
      break;
    }
    working = migration.run(working);
    working.version = migration.toVersion;
    currentVersion = working.version;
    applied.push(migration);
    if (currentVersion === finalTarget) {
      break;
    }
  }
  return {
    schema: working,
    applied
  };
};
export const createNoopMigration = (version, description) => ({
  fromVersion: version,
  toVersion: version,
  description,
  run: schema => schema
});