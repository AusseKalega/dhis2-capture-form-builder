import React, { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useDataQuery } from '@dhis2/app-runtime';
import { v4 as uuid } from 'uuid';
import { SchemaProvider, useSchemaDispatch, useSchemaSelector } from '../state/schema/schemaContext';
import { schemaActions, selectActiveSchema, selectCanRedo, selectCanUndo, selectIsDirty, selectNodeById, selectNodeMap, selectRootNodeIds } from '../state/schema/schemaStore';
import { createLocalStorageAdapter } from '../state/schema/schemaPersistence';
import { hasOrgUnitAssignments, schemaHasRequiredAssignments } from '../state/schema/schemaGuards';
import './SchemaWorkbench.css';
import { AppFooter } from './AppFooter';
const VALUE_TYPE_OPTIONS = [{
  value: 'TEXT',
  label: 'Text'
}, {
  value: 'LONG_TEXT',
  label: 'Long text'
}, {
  value: 'NUMBER',
  label: 'Number'
}, {
  value: 'INTEGER',
  label: 'Integer'
}, {
  value: 'PERCENTAGE',
  label: 'Percentage'
}, {
  value: 'BOOLEAN',
  label: 'Yes / No'
}, {
  value: 'DATE',
  label: 'Date'
}, {
  value: 'DATETIME',
  label: 'Date & time'
}, {
  value: 'FILE_RESOURCE',
  label: 'File resource'
}, {
  value: 'GEOJSON',
  label: 'Geo location'
}];
const FIELD_PALETTE = [{
  id: 'short-text',
  label: 'Short text',
  description: 'Single-line input for names or IDs',
  kind: 'text',
  valueType: 'TEXT',
  defaultColumnSpan: 6
}, {
  id: 'long-text',
  label: 'Paragraph',
  description: 'Multi-line free text',
  kind: 'textarea',
  valueType: 'LONG_TEXT',
  defaultColumnSpan: 12
}, {
  id: 'number',
  label: 'Number',
  description: 'Numeric entry with validation',
  kind: 'number',
  valueType: 'NUMBER',
  defaultColumnSpan: 6
}, {
  id: 'date',
  label: 'Date',
  description: 'Capture calendar dates',
  kind: 'date',
  valueType: 'DATE',
  defaultColumnSpan: 6
}, {
  id: 'select',
  label: 'Dropdown',
  description: 'Single-select options',
  kind: 'select',
  valueType: 'TEXT',
  defaultOptions: [{
    value: 'option_a',
    label: 'Option A'
  }, {
    value: 'option_b',
    label: 'Option B'
  }],
  defaultColumnSpan: 6
}, {
  id: 'multi-select',
  label: 'Multi-select',
  description: 'Allow multiple selections',
  kind: 'multiSelect',
  valueType: 'TEXT',
  defaultOptions: [{
    value: 'choice_1',
    label: 'Choice 1'
  }, {
    value: 'choice_2',
    label: 'Choice 2'
  }],
  defaultColumnSpan: 6
}, {
  id: 'boolean',
  label: 'Yes / No',
  description: 'Boolean toggle',
  kind: 'boolean',
  valueType: 'BOOLEAN',
  defaultColumnSpan: 4
}, {
  id: 'file',
  label: 'File upload',
  description: 'Collect documents or media',
  kind: 'file',
  valueType: 'FILE_RESOURCE',
  defaultColumnSpan: 12
}, {
  id: 'geo',
  label: 'Geo point',
  description: 'Capture coordinates or shapes',
  kind: 'geolocation',
  valueType: 'GEOJSON',
  defaultColumnSpan: 12
}];
const CONTAINER_PALETTE = [{
  id: 'section',
  label: 'Section',
  description: 'Panel grouping several questions',
  containerKind: 'panel'
}, {
  id: 'tab',
  label: 'Tab',
  description: 'Switchable tabbed grouping',
  containerKind: 'tab'
}, {
  id: 'accordion',
  label: 'Accordion',
  description: 'Expandable block',
  containerKind: 'accordion'
}];
const formMetaQuery = {
  programs: {
    resource: 'programs',
    params: {
      paging: false,
      fields: 'id,displayName,programType'
    }
  },
  orgUnitLevels: {
    resource: 'organisationUnitLevels',
    params: {
      paging: false,
      fields: 'id,level,displayName'
    }
  },
  orgUnits: {
    resource: 'organisationUnits',
    params: {
      paging: false,
      withinUserHierarchy: true,
      fields: 'id,displayName,level,path,parent[id]'
    }
  }
};
const DEFAULT_MATRIX_AXIS = () => ({
  id: uuid(),
  code: `code_${Math.random().toString(16).slice(2, 6)}`,
  label: 'New axis'
});
const DEFAULT_MATRIX_PATTERN = '{rowCode}_{columnCode}';
const matrixCellKey = (rowId, columnId) => `${rowId}:${columnId}`;
const reconcileMatrixMappings = (rows, columns, existing, valueType) => {
  const next = {};
  rows.forEach(row => {
    columns.forEach(column => {
      var _current$valueType;
      const key = matrixCellKey(row.id, column.id);
      const current = existing[key];
      next[key] = current ? {
        ...current,
        valueType: (_current$valueType = current.valueType) !== null && _current$valueType !== void 0 ? _current$valueType : valueType
      } : {
        valueType
      };
    });
  });
  return next;
};
const buildMatrixCellMappings = (rows, columns, valueType) => reconcileMatrixMappings(rows, columns, {}, valueType);
const fieldKindToValueType = {
  text: 'TEXT',
  textarea: 'LONG_TEXT',
  number: 'NUMBER',
  date: 'DATE',
  select: 'TEXT',
  multiSelect: 'TEXT',
  boolean: 'BOOLEAN',
  file: 'FILE_RESOURCE',
  geolocation: 'GEOJSON'
};
const buildParentLookup = schema => {
  if (!schema) {
    return {};
  }
  const lookup = {};
  const visit = (nodeId, parentId) => {
    lookup[nodeId] = parentId;
    const node = schema.nodes[nodeId];
    if (!node) {
      return;
    }
    if (node.type === 'container') {
      node.children.forEach(childId => visit(childId, nodeId));
    }
    if (node.type === 'repeat') {
      node.childIds.forEach(childId => visit(childId, nodeId));
    }
  };
  schema.rootNodeIds.forEach(id => visit(id, null));
  return lookup;
};
const SchemaWorkbenchShell = () => {
  const schema = useSchemaSelector(selectActiveSchema);
  const rootIds = useSchemaSelector(selectRootNodeIds);
  const nodes = useSchemaSelector(selectNodeMap);
  const canUndo = useSchemaSelector(selectCanUndo);
  const canRedo = useSchemaSelector(selectCanRedo);
  const isDirty = useSchemaSelector(selectIsDirty);
  const dispatch = useSchemaDispatch();
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const schemaReadyForLaunch = schemaHasRequiredAssignments(schema);
  const selectedNode = useSchemaSelector(useCallback(state => selectedNodeId ? selectNodeById(state, selectedNodeId) : undefined, [selectedNodeId]));
  useEffect(() => {
    if (selectedNodeId && !nodes[selectedNodeId]) {
      setSelectedNodeId(null);
    }
  }, [nodes, selectedNodeId]);
  const parentLookup = useMemo(() => buildParentLookup(schema), [schema]);
  const insertTargetId = useMemo(() => {
    var _parentLookup$selecte;
    if (!selectedNode) {
      return null;
    }
    if (selectedNode.type === 'container' || selectedNode.type === 'repeat') {
      return selectedNode.id;
    }
    return (_parentLookup$selecte = parentLookup[selectedNode.id]) !== null && _parentLookup$selecte !== void 0 ? _parentLookup$selecte : null;
  }, [parentLookup, selectedNode]);
  const selectNode = nodeId => setSelectedNodeId(nodeId);
  const handleAddField = template => {
    var _template$defaultColu;
    const node = {
      id: uuid(),
      type: 'field',
      label: template.label,
      fieldKind: template.kind,
      dhis2Mapping: {
        valueType: template.valueType
      },
      options: template.defaultOptions,
      columnSpan: (_template$defaultColu = template.defaultColumnSpan) !== null && _template$defaultColu !== void 0 ? _template$defaultColu : 6
    };
    dispatch(schemaActions.addNode(node, insertTargetId !== null && insertTargetId !== void 0 ? insertTargetId : undefined));
    setSelectedNodeId(node.id);
  };
  const handleBackToLanding = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('mode');
    window.location.assign(url.toString());
  };
  const handleAddContainer = template => {
    const node = {
      id: uuid(),
      type: 'container',
      label: template.label,
      containerKind: template.containerKind,
      children: []
    };
    dispatch(schemaActions.addNode(node, insertTargetId !== null && insertTargetId !== void 0 ? insertTargetId : undefined));
    setSelectedNodeId(node.id);
  };
  const handleAddRepeatGroup = () => {
    const node = {
      id: uuid(),
      type: 'repeat',
      label: 'Repeatable group',
      childIds: [],
      minOccurrences: 1,
      maxOccurrences: undefined
    };
    dispatch(schemaActions.addNode(node, insertTargetId !== null && insertTargetId !== void 0 ? insertTargetId : undefined));
    setSelectedNodeId(node.id);
  };
  const handleAddMatrix = () => {
    const defaultValueType = 'TEXT';
    const rows = [{
      ...DEFAULT_MATRIX_AXIS(),
      label: 'Row 1'
    }, {
      ...DEFAULT_MATRIX_AXIS(),
      label: 'Row 2'
    }];
    const columns = [{
      ...DEFAULT_MATRIX_AXIS(),
      label: 'Column A'
    }, {
      ...DEFAULT_MATRIX_AXIS(),
      label: 'Column B'
    }];
    const node = {
      id: uuid(),
      type: 'matrix',
      label: 'Matrix grid',
      rows,
      columns,
      mappingMode: 'pattern',
      cellValueType: defaultValueType,
      cellMappings: buildMatrixCellMappings(rows, columns, defaultValueType),
      patternTemplate: DEFAULT_MATRIX_PATTERN,
      allowBulkPaste: true
    };
    dispatch(schemaActions.addNode(node, insertTargetId !== null && insertTargetId !== void 0 ? insertTargetId : undefined));
    setSelectedNodeId(node.id);
  };
  const handleRemoveNode = nodeId => {
    dispatch(schemaActions.removeNode(nodeId));
    if (selectedNodeId === nodeId) {
      setSelectedNodeId(null);
    }
  };
  const handleMoveNode = (parentId, fromIndex, toIndex) => {
    dispatch(schemaActions.reorderChildren(parentId, fromIndex, toIndex));
  };
  const handleExportSchema = () => {
    var _schema$name;
    if (!schema) {
      return;
    }
    const filenameSafe = ((_schema$name = schema.name) === null || _schema$name === void 0 ? void 0 : _schema$name.trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '')) || 'capture-form';
    const blob = new Blob([JSON.stringify(schema, null, 2)], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filenameSafe}.schema.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };
  const handleLaunchPreview = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('mode', 'preview');
    window.open(url.toString(), '_blank', 'noopener,noreferrer');
  };
  const destinationLabel = useMemo(() => {
    if (!selectedNode) {
      return 'the root of the form';
    }
    if (selectedNode.type === 'container' || selectedNode.type === 'repeat') {
      return `${selectedNode.label} (${selectedNode.type})`;
    }
    const parentId = parentLookup[selectedNode.id];
    if (!parentId) {
      return 'the root of the form';
    }
    const parentNode = nodes[parentId];
    return parentNode ? `${parentNode.label} (${parentNode.type})` : 'the root of the form';
  }, [nodes, parentLookup, selectedNode]);
  return /*#__PURE__*/React.createElement("section", {
    className: "schema-workbench"
  }, /*#__PURE__*/React.createElement("header", {
    className: "workbench-header"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h1", null, "CaptureFormBuilder Workbench"), /*#__PURE__*/React.createElement("p", null, "Design and preview complex data-entry forms with autosave.")), /*#__PURE__*/React.createElement("div", {
    className: "workbench-header__actions"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: "ghost",
    onClick: handleBackToLanding
  }, "\u2190 Back to home"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: handleLaunchPreview,
    disabled: !schemaReadyForLaunch,
    title: schemaReadyForLaunch ? undefined : 'Assign a DHIS2 program plus at least one organisation scope before launching.'
  }, "Save & Launch in DHIS2"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: handleExportSchema,
    disabled: !schema
  }, "Export schema JSON"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => dispatch(schemaActions.undo()),
    disabled: !canUndo
  }, "Undo"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => dispatch(schemaActions.redo()),
    disabled: !canRedo
  }, "Redo"), /*#__PURE__*/React.createElement("span", {
    className: `dirty-indicator ${isDirty ? 'is-dirty' : ''}`
  }, isDirty ? 'Unsaved changes pending sync…' : 'All changes saved'))), /*#__PURE__*/React.createElement("div", {
    className: "workbench-grid"
  }, /*#__PURE__*/React.createElement(PalettePanel, {
    destinationLabel: destinationLabel,
    onAddField: handleAddField,
    onAddContainer: handleAddContainer,
    onAddMatrix: handleAddMatrix,
    onAddRepeat: handleAddRepeatGroup
  }), /*#__PURE__*/React.createElement("div", {
    className: "workbench-canvas"
  }, /*#__PURE__*/React.createElement(FormMetaEditor, {
    schema: schema
  }), /*#__PURE__*/React.createElement(FormOutline, {
    schema: schema,
    rootIds: rootIds,
    nodes: nodes,
    selectedNodeId: selectedNodeId,
    onSelect: selectNode,
    onRemove: handleRemoveNode,
    onMove: handleMoveNode
  })), /*#__PURE__*/React.createElement(NodeInspector, {
    node: selectedNode,
    onRemove: handleRemoveNode
  })));
};
const PalettePanel = ({
  destinationLabel,
  onAddField,
  onAddContainer,
  onAddRepeat,
  onAddMatrix
}) => /*#__PURE__*/React.createElement("aside", {
  className: "palette-panel"
}, /*#__PURE__*/React.createElement("h2", null, "Component palette"), /*#__PURE__*/React.createElement("p", {
  className: "palette-destination"
}, "New components will be inserted inside ", /*#__PURE__*/React.createElement("strong", null, destinationLabel), ". Select a section to target it."), /*#__PURE__*/React.createElement("div", {
  className: "palette-section"
}, /*#__PURE__*/React.createElement("h3", null, "Fields"), FIELD_PALETTE.map(item => /*#__PURE__*/React.createElement("button", {
  key: item.id,
  type: "button",
  className: "palette-card",
  onClick: () => onAddField(item)
}, /*#__PURE__*/React.createElement("strong", null, item.label), /*#__PURE__*/React.createElement("span", null, item.description)))), /*#__PURE__*/React.createElement("div", {
  className: "palette-section"
}, /*#__PURE__*/React.createElement("h3", null, "Layout"), CONTAINER_PALETTE.map(item => /*#__PURE__*/React.createElement("button", {
  key: item.id,
  type: "button",
  className: "palette-card",
  onClick: () => onAddContainer(item)
}, /*#__PURE__*/React.createElement("strong", null, item.label), /*#__PURE__*/React.createElement("span", null, item.description))), /*#__PURE__*/React.createElement("button", {
  type: "button",
  className: "palette-card",
  onClick: onAddRepeat
}, /*#__PURE__*/React.createElement("strong", null, "Repeatable group"), /*#__PURE__*/React.createElement("span", null, "Let users add multiple occurrences of a block")), /*#__PURE__*/React.createElement("button", {
  type: "button",
  className: "palette-card",
  onClick: onAddMatrix
}, /*#__PURE__*/React.createElement("strong", null, "Matrix grid"), /*#__PURE__*/React.createElement("span", null, "Capture row/column intersections (e.g. scores)"))));
const FormOutline = ({
  schema,
  rootIds,
  nodes,
  selectedNodeId,
  onSelect,
  onRemove,
  onMove
}) => {
  if (!schema) {
    return /*#__PURE__*/React.createElement("div", {
      className: "outline-panel"
    }, "Initializing schema\u2026");
  }
  const renderBranch = (ids, parentId, depth) => {
    if (!ids.length) {
      return /*#__PURE__*/React.createElement(Fragment, null);
    }
    return /*#__PURE__*/React.createElement(Fragment, null, ids.map((nodeId, index) => {
      var _nodes$nodeId, _nodes$nodeId2;
      return /*#__PURE__*/React.createElement(Fragment, {
        key: nodeId
      }, /*#__PURE__*/React.createElement(OutlineNodeRow, {
        node: nodes[nodeId],
        depth: depth,
        isSelected: selectedNodeId === nodeId,
        onSelect: onSelect,
        onRemove: onRemove,
        onMove: onMove,
        parentId: parentId,
        index: index,
        siblingCount: ids.length
      }), ((_nodes$nodeId = nodes[nodeId]) === null || _nodes$nodeId === void 0 ? void 0 : _nodes$nodeId.type) === 'container' && renderBranch(nodes[nodeId].children, nodeId, depth + 1), ((_nodes$nodeId2 = nodes[nodeId]) === null || _nodes$nodeId2 === void 0 ? void 0 : _nodes$nodeId2.type) === 'repeat' && renderBranch(nodes[nodeId].childIds, nodeId, depth + 1));
    }));
  };
  return /*#__PURE__*/React.createElement("div", {
    className: "outline-panel"
  }, /*#__PURE__*/React.createElement("div", {
    className: "outline-header"
  }, /*#__PURE__*/React.createElement("h2", null, "Form structure"), /*#__PURE__*/React.createElement("p", null, "Click any node to edit its properties or to insert new children.")), rootIds.length === 0 ? /*#__PURE__*/React.createElement("div", {
    className: "outline-empty"
  }, "No nodes yet \u2014 choose a component from the palette.") : /*#__PURE__*/React.createElement("div", {
    className: "outline-tree"
  }, renderBranch(rootIds, null, 0)));
};
const OutlineNodeRow = ({
  node,
  depth,
  isSelected,
  parentId,
  index,
  siblingCount,
  onSelect,
  onRemove,
  onMove
}) => {
  if (!node) {
    return null;
  }
  const typeLabel = node.type === 'field' ? `${node.fieldKind} field` : node.type;
  return /*#__PURE__*/React.createElement("div", {
    className: `outline-row ${isSelected ? 'is-selected' : ''}`,
    style: {
      marginLeft: depth * 16
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: "outline-row__main",
    onClick: () => onSelect(node.id)
  }, /*#__PURE__*/React.createElement("span", {
    className: "outline-row__label"
  }, node.label || 'Untitled'), /*#__PURE__*/React.createElement("span", {
    className: "outline-row__meta"
  }, typeLabel)), /*#__PURE__*/React.createElement("div", {
    className: "outline-row__actions"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onMove(parentId, index, index - 1),
    disabled: index === 0,
    "aria-label": "Move up"
  }, "\u2191"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onMove(parentId, index, index + 1),
    disabled: index === siblingCount - 1,
    "aria-label": "Move down"
  }, "\u2193"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onRemove(node.id),
    "aria-label": "Remove node"
  }, "\u2715")));
};
const FormMetaEditor = ({
  schema
}) => {
  var _typedMeta$programs$p, _typedMeta$programs, _typedMeta$orgUnitLev, _typedMeta$orgUnitLev2, _schema$orgUnitScope, _scope$orgUnits, _schema$programRef, _scope$levelIds$lengt, _scope$levelIds2, _scope$orgUnits$lengt, _scope$orgUnits3, _schema$description, _schema$programRef$id, _schema$programRef2;
  const dispatch = useSchemaDispatch();
  const {
    loading: metaLoading,
    error: metaError,
    data: metaData
  } = useDataQuery(formMetaQuery);
  const [orgUnitFilter, setOrgUnitFilter] = useState('');
  const typedMeta = metaData;
  const programOptions = (_typedMeta$programs$p = typedMeta === null || typedMeta === void 0 ? void 0 : (_typedMeta$programs = typedMeta.programs) === null || _typedMeta$programs === void 0 ? void 0 : _typedMeta$programs.programs) !== null && _typedMeta$programs$p !== void 0 ? _typedMeta$programs$p : [];
  const orgUnitLevels = (_typedMeta$orgUnitLev = typedMeta === null || typedMeta === void 0 ? void 0 : (_typedMeta$orgUnitLev2 = typedMeta.orgUnitLevels) === null || _typedMeta$orgUnitLev2 === void 0 ? void 0 : _typedMeta$orgUnitLev2.organisationUnitLevels) !== null && _typedMeta$orgUnitLev !== void 0 ? _typedMeta$orgUnitLev : [];
  const orgUnitOptions = useMemo(() => {
    var _typedMeta$orgUnits$o, _typedMeta$orgUnits;
    const list = (_typedMeta$orgUnits$o = typedMeta === null || typedMeta === void 0 ? void 0 : (_typedMeta$orgUnits = typedMeta.orgUnits) === null || _typedMeta$orgUnits === void 0 ? void 0 : _typedMeta$orgUnits.organisationUnits) !== null && _typedMeta$orgUnits$o !== void 0 ? _typedMeta$orgUnits$o : [];
    return [...list].sort((a, b) => {
      var _ref, _a$path, _ref2, _b$path;
      return ((_ref = (_a$path = a.path) !== null && _a$path !== void 0 ? _a$path : a.displayName) !== null && _ref !== void 0 ? _ref : '').localeCompare((_ref2 = (_b$path = b.path) !== null && _b$path !== void 0 ? _b$path : b.displayName) !== null && _ref2 !== void 0 ? _ref2 : '');
    });
  }, [typedMeta]);
  const filteredOrgUnits = useMemo(() => {
    const query = orgUnitFilter.trim().toLowerCase();
    if (!query) {
      return orgUnitOptions;
    }
    return orgUnitOptions.filter(unit => {
      var _unit$displayName;
      const haystack = `${(_unit$displayName = unit.displayName) !== null && _unit$displayName !== void 0 ? _unit$displayName : ''} ${unit.id}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [orgUnitFilter, orgUnitOptions]);
  if (!schema) {
    return null;
  }
  const handleChange = changes => {
    dispatch(schemaActions.updateForm({
      ...changes,
      updatedAt: new Date().toISOString(),
      updatedBy: 'designer'
    }));
  };
  const scope = (_schema$orgUnitScope = schema.orgUnitScope) !== null && _schema$orgUnitScope !== void 0 ? _schema$orgUnitScope : {
    levelIds: [],
    orgUnits: []
  };
  const selectedOrgIds = new Set(((_scope$orgUnits = scope.orgUnits) !== null && _scope$orgUnits !== void 0 ? _scope$orgUnits : []).map(ou => ou.id));
  const updateScope = nextScope => {
    var _nextScope$levelIds, _nextScope$orgUnits;
    handleChange({
      orgUnitScope: {
        levelIds: (_nextScope$levelIds = nextScope.levelIds) !== null && _nextScope$levelIds !== void 0 ? _nextScope$levelIds : [],
        orgUnits: (_nextScope$orgUnits = nextScope.orgUnits) !== null && _nextScope$orgUnits !== void 0 ? _nextScope$orgUnits : []
      }
    });
  };
  const toggleLevel = level => {
    var _scope$levelIds;
    const current = new Set((_scope$levelIds = scope.levelIds) !== null && _scope$levelIds !== void 0 ? _scope$levelIds : []);
    if (current.has(level)) {
      current.delete(level);
    } else {
      current.add(level);
    }
    updateScope({
      ...scope,
      levelIds: Array.from(current).sort((a, b) => a - b)
    });
  };
  const toggleOrgUnit = unit => {
    var _scope$orgUnits2, _unit$displayName2;
    if (!(unit !== null && unit !== void 0 && unit.id)) {
      return;
    }
    const current = (_scope$orgUnits2 = scope.orgUnits) !== null && _scope$orgUnits2 !== void 0 ? _scope$orgUnits2 : [];
    const exists = current.some(entry => entry.id === unit.id);
    const nextOrgUnits = exists ? current.filter(entry => entry.id !== unit.id) : [...current, {
      id: unit.id,
      name: (_unit$displayName2 = unit.displayName) !== null && _unit$displayName2 !== void 0 ? _unit$displayName2 : unit.id,
      path: unit.path,
      level: unit.level
    }];
    updateScope({
      ...scope,
      orgUnits: nextOrgUnits
    });
  };
  const handleProgramSelect = event => {
    var _match$displayName;
    const nextId = event.target.value;
    if (!nextId) {
      handleChange({
        programRef: null
      });
      return;
    }
    const match = programOptions.find(program => program.id === nextId);
    handleChange({
      programRef: {
        id: nextId,
        name: (_match$displayName = match === null || match === void 0 ? void 0 : match.displayName) !== null && _match$displayName !== void 0 ? _match$displayName : nextId
      }
    });
  };
  const missingProgram = !((_schema$programRef = schema.programRef) !== null && _schema$programRef !== void 0 && _schema$programRef.id);
  const missingOrgScope = !hasOrgUnitAssignments(scope);
  const selectionSummary = `${(_scope$levelIds$lengt = (_scope$levelIds2 = scope.levelIds) === null || _scope$levelIds2 === void 0 ? void 0 : _scope$levelIds2.length) !== null && _scope$levelIds$lengt !== void 0 ? _scope$levelIds$lengt : 0} level(s), ${(_scope$orgUnits$lengt = (_scope$orgUnits3 = scope.orgUnits) === null || _scope$orgUnits3 === void 0 ? void 0 : _scope$orgUnits3.length) !== null && _scope$orgUnits$lengt !== void 0 ? _scope$orgUnits$lengt : 0} org unit(s)`;
  const orgUnitIndent = unit => {
    var _unit$path;
    const depth = ((_unit$path = unit.path) !== null && _unit$path !== void 0 ? _unit$path : '').split('/').filter(Boolean).length - 1; // subtract root marker
    return Math.max(0, depth - 1) * 12;
  };
  return /*#__PURE__*/React.createElement("div", {
    className: "form-meta"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", {
    htmlFor: "form-name"
  }, "Form name"), /*#__PURE__*/React.createElement("input", {
    id: "form-name",
    type: "text",
    value: schema.name,
    onChange: event => handleChange({
      name: event.target.value
    })
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", {
    htmlFor: "form-description"
  }, "Description"), /*#__PURE__*/React.createElement("textarea", {
    id: "form-description",
    value: (_schema$description = schema.description) !== null && _schema$description !== void 0 ? _schema$description : '',
    onChange: event => handleChange({
      description: event.target.value
    })
  })), /*#__PURE__*/React.createElement("div", {
    className: "form-meta__inline"
  }, /*#__PURE__*/React.createElement("label", {
    htmlFor: "form-version"
  }, "Version"), /*#__PURE__*/React.createElement("input", {
    id: "form-version",
    type: "number",
    min: 1,
    value: schema.version,
    onChange: event => handleChange({
      version: Number(event.target.value) || 1
    })
  }), /*#__PURE__*/React.createElement("label", {
    htmlFor: "form-id"
  }, "Schema ID"), /*#__PURE__*/React.createElement("input", {
    id: "form-id",
    type: "text",
    value: schema.id,
    onChange: event => handleChange({
      id: event.target.value
    })
  })), /*#__PURE__*/React.createElement("section", {
    className: "form-meta__scope"
  }, /*#__PURE__*/React.createElement("header", null, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h3", null, "DHIS2 targeting"), /*#__PURE__*/React.createElement("p", null, "Specify where this form can run. Program + at least one organisation scope is required.")), /*#__PURE__*/React.createElement("span", {
    className: "form-meta__selection-count"
  }, selectionSummary)), /*#__PURE__*/React.createElement("div", {
    className: "form-meta__scope-grid"
  }, /*#__PURE__*/React.createElement("article", null, /*#__PURE__*/React.createElement("label", {
    htmlFor: "form-program"
  }, "Program *"), metaLoading ? /*#__PURE__*/React.createElement("p", {
    className: "form-meta__hint"
  }, "Loading programs\u2026") : metaError ? /*#__PURE__*/React.createElement("p", {
    className: "form-meta__validation"
  }, "Unable to load programs.") : programOptions.length ? /*#__PURE__*/React.createElement("select", {
    id: "form-program",
    value: (_schema$programRef$id = (_schema$programRef2 = schema.programRef) === null || _schema$programRef2 === void 0 ? void 0 : _schema$programRef2.id) !== null && _schema$programRef$id !== void 0 ? _schema$programRef$id : '',
    onChange: handleProgramSelect
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "Select a DHIS2 program\u2026"), programOptions.map(program => {
    var _program$displayName;
    return /*#__PURE__*/React.createElement("option", {
      key: program.id,
      value: program.id
    }, (_program$displayName = program.displayName) !== null && _program$displayName !== void 0 ? _program$displayName : program.id);
  })) : /*#__PURE__*/React.createElement("p", {
    className: "form-meta__validation"
  }, "No programs available for your user."), missingProgram && /*#__PURE__*/React.createElement("p", {
    className: "form-meta__validation"
  }, "Program assignment required.")), /*#__PURE__*/React.createElement("article", null, /*#__PURE__*/React.createElement("label", null, "Allowed org unit levels"), metaLoading ? /*#__PURE__*/React.createElement("p", {
    className: "form-meta__hint"
  }, "Loading levels\u2026") : metaError ? /*#__PURE__*/React.createElement("p", {
    className: "form-meta__validation"
  }, "Unable to load organisation unit levels.") : orgUnitLevels.length ? /*#__PURE__*/React.createElement("div", {
    className: "form-meta__checkbox-list"
  }, orgUnitLevels.map(level => {
    var _scope$levelIds$inclu, _scope$levelIds3, _level$displayName;
    return /*#__PURE__*/React.createElement("label", {
      key: level.id
    }, /*#__PURE__*/React.createElement("input", {
      type: "checkbox",
      checked: (_scope$levelIds$inclu = (_scope$levelIds3 = scope.levelIds) === null || _scope$levelIds3 === void 0 ? void 0 : _scope$levelIds3.includes(level.level)) !== null && _scope$levelIds$inclu !== void 0 ? _scope$levelIds$inclu : false,
      onChange: () => toggleLevel(level.level)
    }), "L", level.level, ": ", (_level$displayName = level.displayName) !== null && _level$displayName !== void 0 ? _level$displayName : level.id);
  })) : /*#__PURE__*/React.createElement("p", {
    className: "form-meta__hint"
  }, "No org unit level metadata found.")), /*#__PURE__*/React.createElement("article", null, /*#__PURE__*/React.createElement("label", {
    htmlFor: "org-filter"
  }, "Specific organisation units"), /*#__PURE__*/React.createElement("input", {
    id: "org-filter",
    type: "text",
    placeholder: "Search by name or ID",
    value: orgUnitFilter,
    onChange: event => setOrgUnitFilter(event.target.value)
  }), metaLoading ? /*#__PURE__*/React.createElement("p", {
    className: "form-meta__hint"
  }, "Loading organisation units\u2026") : metaError ? /*#__PURE__*/React.createElement("p", {
    className: "form-meta__validation"
  }, "Unable to load organisation units.") : orgUnitOptions.length ? /*#__PURE__*/React.createElement("div", {
    className: "form-meta__org-list"
  }, filteredOrgUnits.map(unit => {
    var _unit$displayName3, _unit$level;
    return /*#__PURE__*/React.createElement("label", {
      key: unit.id,
      style: {
        paddingLeft: orgUnitIndent(unit)
      }
    }, /*#__PURE__*/React.createElement("input", {
      type: "checkbox",
      checked: selectedOrgIds.has(unit.id),
      onChange: () => toggleOrgUnit(unit)
    }), /*#__PURE__*/React.createElement("span", null, (_unit$displayName3 = unit.displayName) !== null && _unit$displayName3 !== void 0 ? _unit$displayName3 : unit.id), /*#__PURE__*/React.createElement("small", null, "L", (_unit$level = unit.level) !== null && _unit$level !== void 0 ? _unit$level : '?', " \xB7 ", unit.id));
  }), !filteredOrgUnits.length && /*#__PURE__*/React.createElement("p", {
    className: "form-meta__hint"
  }, "No organisation units match \u201C", orgUnitFilter, "\u201D.")) : /*#__PURE__*/React.createElement("p", {
    className: "form-meta__hint"
  }, "No organisation units available."))), missingOrgScope && /*#__PURE__*/React.createElement("p", {
    className: "form-meta__validation"
  }, "Select at least one org unit level or specific org unit.")));
};
const NodeInspector = ({
  node,
  onRemove
}) => {
  var _node$options, _node$dhis2Mapping$va, _node$dhis2Mapping, _ref3, _node$columnSpan, _node$dhis2Mapping$el, _node$dhis2Mapping2, _node$dhis2Mapping$at, _node$dhis2Mapping3, _node$minOccurrences, _node$minOccurrences2, _node$maxOccurrences;
  const dispatch = useSchemaDispatch();
  if (!node) {
    return /*#__PURE__*/React.createElement("aside", {
      className: "inspector-panel"
    }, /*#__PURE__*/React.createElement("h2", null, "Inspector"), /*#__PURE__*/React.createElement("p", null, "Select a field, section, matrix, or repeat group to edit its properties."));
  }
  const updateNode = changes => {
    dispatch(schemaActions.updateNode(node.id, changes));
  };
  const updateMapping = updates => {
    updateNode({
      dhis2Mapping: {
        ...node.dhis2Mapping,
        ...updates
      }
    });
  };
  const fieldOptionsText = node.type === 'field' ? ((_node$options = node.options) !== null && _node$options !== void 0 ? _node$options : []).map(opt => `${opt.value}|${opt.label}`).join('\n') : '';
  const handleFieldOptionsChange = text => {
    if (node.type !== 'field') {
      return;
    }
    const rows = text.split('\n').map(line => line.trim()).filter(Boolean).map((line, idx) => {
      const [value, label] = line.split('|').map(part => part.trim());
      const safeValue = value || `option_${idx + 1}`;
      return {
        value: safeValue,
        label: label || safeValue
      };
    });
    updateNode({
      options: rows
    });
  };
  return /*#__PURE__*/React.createElement("aside", {
    className: "inspector-panel"
  }, /*#__PURE__*/React.createElement("div", {
    className: "inspector-header"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h2", null, node.label || 'Untitled node'), /*#__PURE__*/React.createElement("span", {
    className: "inspector-type"
  }, node.type === 'field' ? `${node.fieldKind} field` : node.type)), /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: "ghost",
    onClick: () => onRemove(node.id)
  }, "Delete")), /*#__PURE__*/React.createElement("label", {
    htmlFor: "node-label"
  }, "Display label"), /*#__PURE__*/React.createElement("input", {
    id: "node-label",
    type: "text",
    value: node.label,
    onChange: event => updateNode({
      label: event.target.value
    })
  }), node.type === 'field' && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("label", {
    htmlFor: "field-kind"
  }, "Field type"), /*#__PURE__*/React.createElement("select", {
    id: "field-kind",
    value: node.fieldKind,
    onChange: event => {
      const nextKind = event.target.value;
      updateNode({
        fieldKind: nextKind,
        dhis2Mapping: {
          ...node.dhis2Mapping,
          valueType: fieldKindToValueType[nextKind]
        }
      });
    }
  }, Object.keys(fieldKindToValueType).map(kind => /*#__PURE__*/React.createElement("option", {
    key: kind,
    value: kind
  }, kind))), /*#__PURE__*/React.createElement("label", {
    htmlFor: "value-type"
  }, "DHIS2 value type"), /*#__PURE__*/React.createElement("select", {
    id: "value-type",
    value: (_node$dhis2Mapping$va = (_node$dhis2Mapping = node.dhis2Mapping) === null || _node$dhis2Mapping === void 0 ? void 0 : _node$dhis2Mapping.valueType) !== null && _node$dhis2Mapping$va !== void 0 ? _node$dhis2Mapping$va : fieldKindToValueType[node.fieldKind],
    onChange: event => updateMapping({
      valueType: event.target.value
    })
  }, VALUE_TYPE_OPTIONS.map(option => /*#__PURE__*/React.createElement("option", {
    key: option.value,
    value: option.value
  }, option.label))), (node.fieldKind === 'select' || node.fieldKind === 'multiSelect') && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("label", {
    htmlFor: "field-options"
  }, "Options (value|label per line)"), /*#__PURE__*/React.createElement("textarea", {
    id: "field-options",
    value: fieldOptionsText,
    placeholder: "code|Label",
    onChange: event => handleFieldOptionsChange(event.target.value)
  })), /*#__PURE__*/React.createElement("label", {
    htmlFor: "default-value"
  }, "Default value"), /*#__PURE__*/React.createElement("input", {
    id: "default-value",
    type: "text",
    value: (_ref3 = node.defaultValue) !== null && _ref3 !== void 0 ? _ref3 : '',
    onChange: event => updateNode({
      defaultValue: event.target.value
    })
  }), /*#__PURE__*/React.createElement("label", {
    htmlFor: "field-column-span"
  }, "Column span (1-12)"), /*#__PURE__*/React.createElement("input", {
    id: "field-column-span",
    type: "number",
    min: 1,
    max: 12,
    value: (_node$columnSpan = node.columnSpan) !== null && _node$columnSpan !== void 0 ? _node$columnSpan : 12,
    onChange: event => {
      const raw = Number(event.target.value);
      const span = Number.isFinite(raw) ? Math.min(12, Math.max(1, raw)) : 12;
      updateNode({
        columnSpan: span
      });
    }
  }), /*#__PURE__*/React.createElement("p", {
    className: "inspector-hint"
  }, "12 spans the full row, 6 allows two fields per row, 4 allows three."), /*#__PURE__*/React.createElement("fieldset", {
    className: "inspector-fieldset"
  }, /*#__PURE__*/React.createElement("legend", null, "DHIS2 mapping"), /*#__PURE__*/React.createElement("label", {
    htmlFor: "element-id"
  }, "Data element ID"), /*#__PURE__*/React.createElement("input", {
    id: "element-id",
    type: "text",
    value: (_node$dhis2Mapping$el = (_node$dhis2Mapping2 = node.dhis2Mapping) === null || _node$dhis2Mapping2 === void 0 ? void 0 : _node$dhis2Mapping2.elementId) !== null && _node$dhis2Mapping$el !== void 0 ? _node$dhis2Mapping$el : '',
    onChange: event => updateMapping({
      elementId: event.target.value
    })
  }), /*#__PURE__*/React.createElement("label", {
    htmlFor: "attribute-id"
  }, "Tracked entity attribute"), /*#__PURE__*/React.createElement("input", {
    id: "attribute-id",
    type: "text",
    value: (_node$dhis2Mapping$at = (_node$dhis2Mapping3 = node.dhis2Mapping) === null || _node$dhis2Mapping3 === void 0 ? void 0 : _node$dhis2Mapping3.attributeId) !== null && _node$dhis2Mapping$at !== void 0 ? _node$dhis2Mapping$at : '',
    onChange: event => updateMapping({
      attributeId: event.target.value
    })
  }))), node.type === 'container' && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("label", {
    htmlFor: "container-kind"
  }, "Layout style"), /*#__PURE__*/React.createElement("select", {
    id: "container-kind",
    value: node.containerKind,
    onChange: event => updateNode({
      containerKind: event.target.value
    })
  }, /*#__PURE__*/React.createElement("option", {
    value: "panel"
  }, "Section"), /*#__PURE__*/React.createElement("option", {
    value: "tab"
  }, "Tab"), /*#__PURE__*/React.createElement("option", {
    value: "accordion"
  }, "Accordion")), /*#__PURE__*/React.createElement("p", {
    className: "inspector-hint"
  }, "Add children by selecting this container and picking items from the palette.")), node.type === 'repeat' && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("label", {
    htmlFor: "min-occurrences"
  }, "Minimum entries"), /*#__PURE__*/React.createElement("input", {
    id: "min-occurrences",
    type: "number",
    min: 0,
    value: (_node$minOccurrences = node.minOccurrences) !== null && _node$minOccurrences !== void 0 ? _node$minOccurrences : 0,
    onChange: event => updateNode({
      minOccurrences: Number(event.target.value)
    })
  }), /*#__PURE__*/React.createElement("label", {
    htmlFor: "max-occurrences"
  }, "Maximum entries"), /*#__PURE__*/React.createElement("input", {
    id: "max-occurrences",
    type: "number",
    min: (_node$minOccurrences2 = node.minOccurrences) !== null && _node$minOccurrences2 !== void 0 ? _node$minOccurrences2 : 0,
    value: (_node$maxOccurrences = node.maxOccurrences) !== null && _node$maxOccurrences !== void 0 ? _node$maxOccurrences : '',
    onChange: event => updateNode({
      maxOccurrences: event.target.value ? Number(event.target.value) : undefined
    })
  }), /*#__PURE__*/React.createElement("p", {
    className: "inspector-hint"
  }, "Repeatable groups can contain their own layout and field nodes.")), node.type === 'matrix' && /*#__PURE__*/React.createElement(MatrixEditor, {
    node: node,
    onUpdate: updateNode
  }));
};
const MatrixEditor = ({
  node,
  onUpdate
}) => {
  var _node$patternTemplate;
  const patternTemplate = (_node$patternTemplate = node.patternTemplate) !== null && _node$patternTemplate !== void 0 ? _node$patternTemplate : DEFAULT_MATRIX_PATTERN;
  const updateAxis = (axis, nextAxis) => {
    const nextRows = axis === 'rows' ? nextAxis : node.rows;
    const nextColumns = axis === 'columns' ? nextAxis : node.columns;
    const nextMappings = reconcileMatrixMappings(nextRows, nextColumns, node.cellMappings, node.cellValueType);
    onUpdate({
      [axis]: nextAxis,
      cellMappings: nextMappings
    });
  };
  const handleAxisChange = (axis, index, changes) => {
    const next = [...node[axis]];
    next[index] = {
      ...next[index],
      ...changes
    };
    updateAxis(axis, next);
  };
  const appendAxis = axis => {
    const next = [...node[axis], DEFAULT_MATRIX_AXIS()];
    updateAxis(axis, next);
  };
  const removeAxis = (axis, index) => {
    if (node[axis].length <= 1) {
      return;
    }
    const next = node[axis].filter((_, idx) => idx !== index);
    updateAxis(axis, next);
  };
  const handleCellMappingChange = (rowId, columnId, updates) => {
    var _node$cellMappings$ke, _existing$valueType;
    const key = matrixCellKey(rowId, columnId);
    const existing = (_node$cellMappings$ke = node.cellMappings[key]) !== null && _node$cellMappings$ke !== void 0 ? _node$cellMappings$ke : {
      valueType: node.cellValueType
    };
    const next = {
      ...node.cellMappings,
      [key]: {
        ...existing,
        ...updates,
        valueType: (_existing$valueType = existing.valueType) !== null && _existing$valueType !== void 0 ? _existing$valueType : node.cellValueType
      }
    };
    onUpdate({
      cellMappings: next
    });
  };
  const handleMatrixValueTypeChange = nextValue => {
    const remapped = {};
    Object.entries(node.cellMappings).forEach(([key, mapping]) => {
      remapped[key] = {
        ...mapping,
        valueType: nextValue
      };
    });
    const ensured = reconcileMatrixMappings(node.rows, node.columns, remapped, nextValue);
    onUpdate({
      cellValueType: nextValue,
      cellMappings: ensured
    });
  };
  const handleGeneratePattern = () => {
    const template = patternTemplate.trim();
    if (!template) {
      return;
    }
    const next = {
      ...node.cellMappings
    };
    node.rows.forEach(row => {
      node.columns.forEach(column => {
        var _next$key, _row$code, _row$label, _column$code, _column$label;
        const key = matrixCellKey(row.id, column.id);
        const current = (_next$key = next[key]) !== null && _next$key !== void 0 ? _next$key : {
          valueType: node.cellValueType
        };
        const elementId = template.replace(/\{rowCode\}/gi, (_row$code = row.code) !== null && _row$code !== void 0 ? _row$code : '').replace(/\{rowLabel\}/gi, (_row$label = row.label) !== null && _row$label !== void 0 ? _row$label : '').replace(/\{columnCode\}/gi, (_column$code = column.code) !== null && _column$code !== void 0 ? _column$code : '').replace(/\{columnLabel\}/gi, (_column$label = column.label) !== null && _column$label !== void 0 ? _column$label : '');
        next[key] = {
          ...current,
          elementId
        };
      });
    });
    onUpdate({
      cellMappings: next
    });
  };
  return /*#__PURE__*/React.createElement("div", {
    className: "matrix-editor"
  }, /*#__PURE__*/React.createElement("h3", null, "Matrix configuration"), /*#__PURE__*/React.createElement("label", {
    htmlFor: "matrix-mode"
  }, "Value mapping"), /*#__PURE__*/React.createElement("select", {
    id: "matrix-mode",
    value: node.mappingMode,
    onChange: event => onUpdate({
      mappingMode: event.target.value
    })
  }, /*#__PURE__*/React.createElement("option", {
    value: "pattern"
  }, "Pattern template"), /*#__PURE__*/React.createElement("option", {
    value: "explicit"
  }, "Explicit per cell")), /*#__PURE__*/React.createElement("label", {
    htmlFor: "matrix-value-type"
  }, "DHIS2 value type"), /*#__PURE__*/React.createElement("select", {
    id: "matrix-value-type",
    value: node.cellValueType,
    onChange: event => handleMatrixValueTypeChange(event.target.value)
  }, VALUE_TYPE_OPTIONS.map(option => /*#__PURE__*/React.createElement("option", {
    key: option.value,
    value: option.value
  }, option.label))), node.mappingMode === 'pattern' && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("label", {
    htmlFor: "matrix-pattern"
  }, "Pattern template"), /*#__PURE__*/React.createElement("input", {
    id: "matrix-pattern",
    type: "text",
    value: patternTemplate,
    onChange: event => onUpdate({
      patternTemplate: event.target.value
    })
  }), /*#__PURE__*/React.createElement("p", {
    className: "inspector-hint"
  }, "Use placeholders like ", '{rowCode}', ", ", '{rowLabel}', ", ", '{columnCode}', ", ", '{columnLabel}'), /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: "ghost",
    onClick: handleGeneratePattern
  }, "Apply pattern to cells")), /*#__PURE__*/React.createElement("label", {
    className: "inspector-hint",
    htmlFor: "matrix-bulk"
  }, /*#__PURE__*/React.createElement("input", {
    id: "matrix-bulk",
    type: "checkbox",
    checked: node.allowBulkPaste,
    onChange: event => onUpdate({
      allowBulkPaste: event.target.checked
    })
  }), "\xA0Allow spreadsheet-style paste"), /*#__PURE__*/React.createElement("div", {
    className: "matrix-axis-list"
  }, /*#__PURE__*/React.createElement("h4", null, "Rows"), node.rows.map((row, index) => /*#__PURE__*/React.createElement("div", {
    key: row.id,
    className: "matrix-axis-item"
  }, /*#__PURE__*/React.createElement("input", {
    type: "text",
    value: row.label,
    placeholder: "Label",
    onChange: event => handleAxisChange('rows', index, {
      label: event.target.value
    })
  }), /*#__PURE__*/React.createElement("input", {
    type: "text",
    value: row.code,
    placeholder: "Code",
    onChange: event => handleAxisChange('rows', index, {
      code: event.target.value
    })
  }), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => removeAxis('rows', index),
    disabled: node.rows.length <= 1
  }, "\u2715"))), /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: "ghost",
    onClick: () => appendAxis('rows')
  }, "+ Add row")), /*#__PURE__*/React.createElement("div", {
    className: "matrix-axis-list"
  }, /*#__PURE__*/React.createElement("h4", null, "Columns"), node.columns.map((column, index) => /*#__PURE__*/React.createElement("div", {
    key: column.id,
    className: "matrix-axis-item"
  }, /*#__PURE__*/React.createElement("input", {
    type: "text",
    value: column.label,
    placeholder: "Label",
    onChange: event => handleAxisChange('columns', index, {
      label: event.target.value
    })
  }), /*#__PURE__*/React.createElement("input", {
    type: "text",
    value: column.code,
    placeholder: "Code",
    onChange: event => handleAxisChange('columns', index, {
      code: event.target.value
    })
  }), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => removeAxis('columns', index),
    disabled: node.columns.length <= 1
  }, "\u2715"))), /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: "ghost",
    onClick: () => appendAxis('columns')
  }, "+ Add column")), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h4", null, "Cell mappings"), /*#__PURE__*/React.createElement("table", {
    className: "matrix-mapping-table"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("th", null), node.columns.map(column => /*#__PURE__*/React.createElement("th", {
    key: column.id
  }, column.label)))), /*#__PURE__*/React.createElement("tbody", null, node.rows.map(row => /*#__PURE__*/React.createElement("tr", {
    key: row.id
  }, /*#__PURE__*/React.createElement("th", null, row.label), node.columns.map(column => {
    var _node$cellMappings$ke2, _mapping$elementId, _mapping$attributeId;
    const key = matrixCellKey(row.id, column.id);
    const mapping = (_node$cellMappings$ke2 = node.cellMappings[key]) !== null && _node$cellMappings$ke2 !== void 0 ? _node$cellMappings$ke2 : {
      valueType: node.cellValueType
    };
    return /*#__PURE__*/React.createElement("td", {
      key: key
    }, /*#__PURE__*/React.createElement("input", {
      type: "text",
      placeholder: "Data element ID",
      value: (_mapping$elementId = mapping.elementId) !== null && _mapping$elementId !== void 0 ? _mapping$elementId : '',
      onChange: event => handleCellMappingChange(row.id, column.id, {
        elementId: event.target.value || undefined
      })
    }), /*#__PURE__*/React.createElement("input", {
      type: "text",
      placeholder: "Tracked attribute ID",
      value: (_mapping$attributeId = mapping.attributeId) !== null && _mapping$attributeId !== void 0 ? _mapping$attributeId : '',
      onChange: event => handleCellMappingChange(row.id, column.id, {
        attributeId: event.target.value || undefined
      })
    }));
  })))))));
};
export const SchemaWorkbench = () => {
  const persistenceAdapter = useMemo(() => createLocalStorageAdapter(), []);
  return /*#__PURE__*/React.createElement(SchemaProvider, {
    persistenceAdapter: persistenceAdapter
  }, /*#__PURE__*/React.createElement("div", {
    className: "workbench-shell"
  }, /*#__PURE__*/React.createElement(SchemaWorkbenchShell, null), /*#__PURE__*/React.createElement(AppFooter, null)));
};