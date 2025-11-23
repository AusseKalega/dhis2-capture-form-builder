import React, { Fragment, ReactElement, useCallback, useEffect, useMemo, useState } from 'react';
import { useDataQuery } from '@dhis2/app-runtime';
import { v4 as uuid } from 'uuid';
import { SchemaProvider, useSchemaDispatch, useSchemaSelector } from '../state/schema/schemaContext';
import {
    schemaActions,
    selectActiveSchema,
    selectCanRedo,
    selectCanUndo,
    selectIsDirty,
    selectNodeById,
    selectNodeMap,
    selectRootNodeIds,
} from '../state/schema/schemaStore';
import { createLocalStorageAdapter } from '../state/schema/schemaPersistence';
import {
    ContainerNode,
    Dhis2Mapping,
    FieldKind,
    FieldNode,
    FormNode,
    FormSchema,
    MatrixAxis,
    MatrixNode,
    OrgUnitReference,
    OrgUnitScope,
    RepeatGroupNode,
    ValueType,
} from '../state/schema/schemaTypes';
import { hasOrgUnitAssignments, schemaHasRequiredAssignments } from '../state/schema/schemaGuards';
import './SchemaWorkbench.css';
import { AppFooter } from './AppFooter';

type FieldPaletteItem = {
    id: string;
    label: string;
    description: string;
    kind: FieldKind;
    valueType: ValueType;
    defaultOptions?: Array<{ value: string; label: string }>;
    defaultColumnSpan?: number;
};

type ContainerPaletteItem = {
    id: string;
    label: string;
    description: string;
    containerKind: ContainerNode['containerKind'];
};

const VALUE_TYPE_OPTIONS: Array<{ label: string; value: ValueType }> = [
    { value: 'TEXT', label: 'Text' },
    { value: 'LONG_TEXT', label: 'Long text' },
    { value: 'NUMBER', label: 'Number' },
    { value: 'INTEGER', label: 'Integer' },
    { value: 'PERCENTAGE', label: 'Percentage' },
    { value: 'BOOLEAN', label: 'Yes / No' },
    { value: 'DATE', label: 'Date' },
    { value: 'DATETIME', label: 'Date & time' },
    { value: 'FILE_RESOURCE', label: 'File resource' },
    { value: 'GEOJSON', label: 'Geo location' },
];

const FIELD_PALETTE: FieldPaletteItem[] = [
    {
        id: 'short-text',
        label: 'Short text',
        description: 'Single-line input for names or IDs',
        kind: 'text',
        valueType: 'TEXT',
        defaultColumnSpan: 6,
    },
    {
        id: 'long-text',
        label: 'Paragraph',
        description: 'Multi-line free text',
        kind: 'textarea',
        valueType: 'LONG_TEXT',
        defaultColumnSpan: 12,
    },
    {
        id: 'number',
        label: 'Number',
        description: 'Numeric entry with validation',
        kind: 'number',
        valueType: 'NUMBER',
        defaultColumnSpan: 6,
    },
    {
        id: 'date',
        label: 'Date',
        description: 'Capture calendar dates',
        kind: 'date',
        valueType: 'DATE',
        defaultColumnSpan: 6,
    },
    {
        id: 'select',
        label: 'Dropdown',
        description: 'Single-select options',
        kind: 'select',
        valueType: 'TEXT',
        defaultOptions: [
            { value: 'option_a', label: 'Option A' },
            { value: 'option_b', label: 'Option B' },
        ],
        defaultColumnSpan: 6,
    },
    {
        id: 'multi-select',
        label: 'Multi-select',
        description: 'Allow multiple selections',
        kind: 'multiSelect',
        valueType: 'TEXT',
        defaultOptions: [
            { value: 'choice_1', label: 'Choice 1' },
            { value: 'choice_2', label: 'Choice 2' },
        ],
        defaultColumnSpan: 6,
    },
    {
        id: 'boolean',
        label: 'Yes / No',
        description: 'Boolean toggle',
        kind: 'boolean',
        valueType: 'BOOLEAN',
        defaultColumnSpan: 4,
    },
    {
        id: 'file',
        label: 'File upload',
        description: 'Collect documents or media',
        kind: 'file',
        valueType: 'FILE_RESOURCE',
        defaultColumnSpan: 12,
    },
    {
        id: 'geo',
        label: 'Geo point',
        description: 'Capture coordinates or shapes',
        kind: 'geolocation',
        valueType: 'GEOJSON',
        defaultColumnSpan: 12,
    },
];

const CONTAINER_PALETTE: ContainerPaletteItem[] = [
    {
        id: 'section',
        label: 'Section',
        description: 'Panel grouping several questions',
        containerKind: 'panel',
    },
    {
        id: 'tab',
        label: 'Tab',
        description: 'Switchable tabbed grouping',
        containerKind: 'tab',
    },
    {
        id: 'accordion',
        label: 'Accordion',
        description: 'Expandable block',
        containerKind: 'accordion',
    },
];

type ProgramOption = { id: string; displayName?: string };
type OrgUnitLevelOption = { id: string; level: number; displayName?: string };
type OrgUnitOption = { id: string; displayName?: string; level?: number; path?: string };
type FormMetaQueryResult = {
    programs?: { programs?: ProgramOption[] };
    orgUnitLevels?: { organisationUnitLevels?: OrgUnitLevelOption[] };
    orgUnits?: { organisationUnits?: OrgUnitOption[] };
};

const formMetaQuery = {
    programs: {
        resource: 'programs',
        params: {
            paging: false,
            fields: 'id,displayName,programType',
        },
    },
    orgUnitLevels: {
        resource: 'organisationUnitLevels',
        params: {
            paging: false,
            fields: 'id,level,displayName',
        },
    },
    orgUnits: {
        resource: 'organisationUnits',
        params: {
            paging: false,
            withinUserHierarchy: true,
            fields: 'id,displayName,level,path,parent[id]',
        },
    },
};

const DEFAULT_MATRIX_AXIS = (): MatrixAxis => ({ id: uuid(), code: `code_${Math.random().toString(16).slice(2, 6)}`, label: 'New axis' });
const DEFAULT_MATRIX_PATTERN = '{rowCode}_{columnCode}';
const matrixCellKey = (rowId: string, columnId: string): string => `${rowId}:${columnId}`;
const reconcileMatrixMappings = (
    rows: MatrixAxis[],
    columns: MatrixAxis[],
    existing: Record<string, Dhis2Mapping>,
    valueType: ValueType
): Record<string, Dhis2Mapping> => {
    const next: Record<string, Dhis2Mapping> = {};
    rows.forEach((row) => {
        columns.forEach((column) => {
            const key = matrixCellKey(row.id, column.id);
            const current = existing[key];
            next[key] = current ? { ...current, valueType: current.valueType ?? valueType } : { valueType };
        });
    });
    return next;
};
const buildMatrixCellMappings = (rows: MatrixAxis[], columns: MatrixAxis[], valueType: ValueType): Record<string, Dhis2Mapping> =>
    reconcileMatrixMappings(rows, columns, {}, valueType);

const fieldKindToValueType: Record<FieldKind, ValueType> = {
    text: 'TEXT',
    textarea: 'LONG_TEXT',
    number: 'NUMBER',
    date: 'DATE',
    select: 'TEXT',
    multiSelect: 'TEXT',
    boolean: 'BOOLEAN',
    file: 'FILE_RESOURCE',
    geolocation: 'GEOJSON',
};

const buildParentLookup = (schema: FormSchema | null | undefined): Record<string, string | null> => {
    if (!schema) {
        return {};
    }
    const lookup: Record<string, string | null> = {};
    const visit = (nodeId: string, parentId: string | null) => {
        lookup[nodeId] = parentId;
        const node = schema.nodes[nodeId];
        if (!node) {
            return;
        }
        if (node.type === 'container') {
            node.children.forEach((childId) => visit(childId, nodeId));
        }
        if (node.type === 'repeat') {
            node.childIds.forEach((childId) => visit(childId, nodeId));
        }
    };
    schema.rootNodeIds.forEach((id) => visit(id, null));
    return lookup;
};

const SchemaWorkbenchShell = (): ReactElement => {
    const schema = useSchemaSelector(selectActiveSchema);
    const rootIds = useSchemaSelector(selectRootNodeIds);
    const nodes = useSchemaSelector(selectNodeMap);
    const canUndo = useSchemaSelector(selectCanUndo);
    const canRedo = useSchemaSelector(selectCanRedo);
    const isDirty = useSchemaSelector(selectIsDirty);
    const dispatch = useSchemaDispatch();
    const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
    const schemaReadyForLaunch = schemaHasRequiredAssignments(schema);

    const selectedNode = useSchemaSelector(
        useCallback((state) => (selectedNodeId ? selectNodeById(state, selectedNodeId) : undefined), [selectedNodeId])
    );

    useEffect(() => {
        if (selectedNodeId && !nodes[selectedNodeId]) {
            setSelectedNodeId(null);
        }
    }, [nodes, selectedNodeId]);

    const parentLookup = useMemo(() => buildParentLookup(schema), [schema]);

    const insertTargetId = useMemo(() => {
        if (!selectedNode) {
            return null;
        }
        if (selectedNode.type === 'container' || selectedNode.type === 'repeat') {
            return selectedNode.id;
        }
        return parentLookup[selectedNode.id] ?? null;
    }, [parentLookup, selectedNode]);

    const selectNode = (nodeId: string) => setSelectedNodeId(nodeId);

    const handleAddField = (template: FieldPaletteItem) => {
        const node: FieldNode = {
            id: uuid(),
            type: 'field',
            label: template.label,
            fieldKind: template.kind,
            dhis2Mapping: { valueType: template.valueType },
            options: template.defaultOptions,
            columnSpan: template.defaultColumnSpan ?? 6,
        };
        dispatch(schemaActions.addNode(node, insertTargetId ?? undefined));
        setSelectedNodeId(node.id);
    };

    const handleBackToLanding = () => {
        const url = new URL(window.location.href);
        url.searchParams.delete('mode');
        window.location.assign(url.toString());
    };

    const handleAddContainer = (template: ContainerPaletteItem) => {
        const node: ContainerNode = {
            id: uuid(),
            type: 'container',
            label: template.label,
            containerKind: template.containerKind,
            children: [],
        };
        dispatch(schemaActions.addNode(node, insertTargetId ?? undefined));
        setSelectedNodeId(node.id);
    };

    const handleAddRepeatGroup = () => {
        const node: RepeatGroupNode = {
            id: uuid(),
            type: 'repeat',
            label: 'Repeatable group',
            childIds: [],
            minOccurrences: 1,
            maxOccurrences: undefined,
        };
        dispatch(schemaActions.addNode(node, insertTargetId ?? undefined));
        setSelectedNodeId(node.id);
    };

    const handleAddMatrix = () => {
        const defaultValueType: ValueType = 'TEXT';
        const rows = [
            { ...DEFAULT_MATRIX_AXIS(), label: 'Row 1' },
            { ...DEFAULT_MATRIX_AXIS(), label: 'Row 2' },
        ];
        const columns = [
            { ...DEFAULT_MATRIX_AXIS(), label: 'Column A' },
            { ...DEFAULT_MATRIX_AXIS(), label: 'Column B' },
        ];
        const node: MatrixNode = {
            id: uuid(),
            type: 'matrix',
            label: 'Matrix grid',
            rows,
            columns,
            mappingMode: 'pattern',
            cellValueType: defaultValueType,
            cellMappings: buildMatrixCellMappings(rows, columns, defaultValueType),
            patternTemplate: DEFAULT_MATRIX_PATTERN,
            allowBulkPaste: true,
        };
        dispatch(schemaActions.addNode(node, insertTargetId ?? undefined));
        setSelectedNodeId(node.id);
    };

    const handleRemoveNode = (nodeId: string) => {
        dispatch(schemaActions.removeNode(nodeId));
        if (selectedNodeId === nodeId) {
            setSelectedNodeId(null);
        }
    };

    const handleMoveNode = (parentId: string | null, fromIndex: number, toIndex: number) => {
        dispatch(schemaActions.reorderChildren(parentId, fromIndex, toIndex));
    };

    const handleExportSchema = () => {
        if (!schema) {
            return;
        }
        const filenameSafe = schema.name?.trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '') || 'capture-form';
        const blob = new Blob([JSON.stringify(schema, null, 2)], { type: 'application/json' });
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

    return (
        <section className="schema-workbench">
            <header className="workbench-header">
                <div>
                    <h1>CaptureFormBuilder Workbench</h1>
                    <p>Design and preview complex data-entry forms with autosave.</p>
                </div>
                <div className="workbench-header__actions">
                    <button type="button" className="ghost" onClick={handleBackToLanding}>
                        ← Back to home
                    </button>
                    <button
                        type="button"
                        onClick={handleLaunchPreview}
                        disabled={!schemaReadyForLaunch}
                        title={
                            schemaReadyForLaunch
                                ? undefined
                                : 'Assign a DHIS2 program plus at least one organisation scope before launching.'
                        }
                    >
                        Save & Launch in DHIS2
                    </button>
                    <button type="button" onClick={handleExportSchema} disabled={!schema}>
                        Export schema JSON
                    </button>
                    <button type="button" onClick={() => dispatch(schemaActions.undo())} disabled={!canUndo}>
                        Undo
                    </button>
                    <button type="button" onClick={() => dispatch(schemaActions.redo())} disabled={!canRedo}>
                        Redo
                    </button>
                    <span className={`dirty-indicator ${isDirty ? 'is-dirty' : ''}`}>
                        {isDirty ? 'Unsaved changes pending sync…' : 'All changes saved'}
                    </span>
                </div>
            </header>
            <div className="workbench-grid">
                <PalettePanel
                    destinationLabel={destinationLabel}
                    onAddField={handleAddField}
                    onAddContainer={handleAddContainer}
                    onAddMatrix={handleAddMatrix}
                    onAddRepeat={handleAddRepeatGroup}
                />
                <div className="workbench-canvas">
                    <FormMetaEditor schema={schema} />
                    <FormOutline
                        schema={schema}
                        rootIds={rootIds}
                        nodes={nodes}
                        selectedNodeId={selectedNodeId}
                        onSelect={selectNode}
                        onRemove={handleRemoveNode}
                        onMove={handleMoveNode}
                    />
                </div>
                <NodeInspector node={selectedNode} onRemove={handleRemoveNode} />
            </div>
        </section>
    );
};

interface PalettePanelProps {
    destinationLabel: string;
    onAddField: (item: FieldPaletteItem) => void;
    onAddContainer: (item: ContainerPaletteItem) => void;
    onAddRepeat: () => void;
    onAddMatrix: () => void;
}

const PalettePanel = ({ destinationLabel, onAddField, onAddContainer, onAddRepeat, onAddMatrix }: PalettePanelProps): ReactElement => (
    <aside className="palette-panel">
        <h2>Component palette</h2>
        <p className="palette-destination">
            New components will be inserted inside <strong>{destinationLabel}</strong>. Select a section to target it.
        </p>
        <div className="palette-section">
            <h3>Fields</h3>
            {FIELD_PALETTE.map((item) => (
                <button key={item.id} type="button" className="palette-card" onClick={() => onAddField(item)}>
                    <strong>{item.label}</strong>
                    <span>{item.description}</span>
                </button>
            ))}
        </div>
        <div className="palette-section">
            <h3>Layout</h3>
            {CONTAINER_PALETTE.map((item) => (
                <button key={item.id} type="button" className="palette-card" onClick={() => onAddContainer(item)}>
                    <strong>{item.label}</strong>
                    <span>{item.description}</span>
                </button>
            ))}
            <button type="button" className="palette-card" onClick={onAddRepeat}>
                <strong>Repeatable group</strong>
                <span>Let users add multiple occurrences of a block</span>
            </button>
            <button type="button" className="palette-card" onClick={onAddMatrix}>
                <strong>Matrix grid</strong>
                <span>Capture row/column intersections (e.g. scores)</span>
            </button>
        </div>
    </aside>
);

interface FormOutlineProps {
    schema: FormSchema | null;
    rootIds: string[];
    nodes: Record<string, FormNode>;
    selectedNodeId: string | null;
    onSelect: (nodeId: string) => void;
    onRemove: (nodeId: string) => void;
    onMove: (parentId: string | null, fromIndex: number, toIndex: number) => void;
}

const FormOutline = ({ schema, rootIds, nodes, selectedNodeId, onSelect, onRemove, onMove }: FormOutlineProps): ReactElement => {
    if (!schema) {
        return <div className="outline-panel">Initializing schema…</div>;
    }

    const renderBranch = (ids: string[], parentId: string | null, depth: number): ReactElement => {
        if (!ids.length) {
            return <Fragment />;
        }
        return (
            <Fragment>
                {ids.map((nodeId, index) => (
                    <Fragment key={nodeId}>
                        <OutlineNodeRow
                            node={nodes[nodeId]}
                            depth={depth}
                            isSelected={selectedNodeId === nodeId}
                            onSelect={onSelect}
                            onRemove={onRemove}
                            onMove={onMove}
                            parentId={parentId}
                            index={index}
                            siblingCount={ids.length}
                        />
                        {nodes[nodeId]?.type === 'container' &&
                            renderBranch((nodes[nodeId] as ContainerNode).children, nodeId, depth + 1)}
                        {nodes[nodeId]?.type === 'repeat' &&
                            renderBranch((nodes[nodeId] as RepeatGroupNode).childIds, nodeId, depth + 1)}
                    </Fragment>
                ))}
            </Fragment>
        );
    };

    return (
        <div className="outline-panel">
            <div className="outline-header">
                <h2>Form structure</h2>
                <p>Click any node to edit its properties or to insert new children.</p>
            </div>
            {rootIds.length === 0 ? (
                <div className="outline-empty">No nodes yet — choose a component from the palette.</div>
            ) : (
                <div className="outline-tree">{renderBranch(rootIds, null, 0)}</div>
            )}
        </div>
    );
};

interface OutlineNodeRowProps {
    node: FormNode | undefined;
    depth: number;
    isSelected: boolean;
    parentId: string | null;
    index: number;
    siblingCount: number;
    onSelect: (nodeId: string) => void;
    onRemove: (nodeId: string) => void;
    onMove: (parentId: string | null, fromIndex: number, toIndex: number) => void;
}

const OutlineNodeRow = ({
    node,
    depth,
    isSelected,
    parentId,
    index,
    siblingCount,
    onSelect,
    onRemove,
    onMove,
}: OutlineNodeRowProps): ReactElement | null => {
    if (!node) {
        return null;
    }
    const typeLabel = node.type === 'field' ? `${node.fieldKind} field` : node.type;
    return (
        <div className={`outline-row ${isSelected ? 'is-selected' : ''}`} style={{ marginLeft: depth * 16 }}>
            <button type="button" className="outline-row__main" onClick={() => onSelect(node.id)}>
                <span className="outline-row__label">{node.label || 'Untitled'}</span>
                <span className="outline-row__meta">{typeLabel}</span>
            </button>
            <div className="outline-row__actions">
                <button
                    type="button"
                    onClick={() => onMove(parentId, index, index - 1)}
                    disabled={index === 0}
                    aria-label="Move up"
                >
                    ↑
                </button>
                <button
                    type="button"
                    onClick={() => onMove(parentId, index, index + 1)}
                    disabled={index === siblingCount - 1}
                    aria-label="Move down"
                >
                    ↓
                </button>
                <button type="button" onClick={() => onRemove(node.id)} aria-label="Remove node">
                    ✕
                </button>
            </div>
        </div>
    );
};

interface FormMetaEditorProps {
    schema: FormSchema | null;
}

const FormMetaEditor = ({ schema }: FormMetaEditorProps): ReactElement | null => {
    const dispatch = useSchemaDispatch();
    const { loading: metaLoading, error: metaError, data: metaData } = useDataQuery(formMetaQuery);
    const [orgUnitFilter, setOrgUnitFilter] = useState('');

    const typedMeta = metaData as FormMetaQueryResult | undefined;
    const programOptions = typedMeta?.programs?.programs ?? [];
    const orgUnitLevels = typedMeta?.orgUnitLevels?.organisationUnitLevels ?? [];
    const orgUnitOptions = useMemo(() => {
        const list = typedMeta?.orgUnits?.organisationUnits ?? [];
        return [...list].sort((a, b) => (a.path ?? a.displayName ?? '').localeCompare(b.path ?? b.displayName ?? ''));
    }, [typedMeta]);

    const filteredOrgUnits = useMemo(() => {
        const query = orgUnitFilter.trim().toLowerCase();
        if (!query) {
            return orgUnitOptions;
        }
        return orgUnitOptions.filter((unit) => {
            const haystack = `${unit.displayName ?? ''} ${unit.id}`.toLowerCase();
            return haystack.includes(query);
        });
    }, [orgUnitFilter, orgUnitOptions]);

    if (!schema) {
        return null;
    }

    const handleChange = (changes: Partial<FormSchema>) => {
        dispatch(schemaActions.updateForm({ ...changes, updatedAt: new Date().toISOString(), updatedBy: 'designer' }));
    };

    const scope: OrgUnitScope = schema.orgUnitScope ?? { levelIds: [], orgUnits: [] };
    const selectedOrgIds = new Set((scope.orgUnits ?? []).map((ou) => ou.id));

    const updateScope = (nextScope: OrgUnitScope) => {
        handleChange({ orgUnitScope: { levelIds: nextScope.levelIds ?? [], orgUnits: nextScope.orgUnits ?? [] } });
    };

    const toggleLevel = (level: number) => {
        const current = new Set(scope.levelIds ?? []);
        if (current.has(level)) {
            current.delete(level);
        } else {
            current.add(level);
        }
        updateScope({ ...scope, levelIds: Array.from(current).sort((a, b) => a - b) });
    };

    const toggleOrgUnit = (unit: OrgUnitOption) => {
        if (!unit?.id) {
            return;
        }
        const current = scope.orgUnits ?? [];
        const exists = current.some((entry) => entry.id === unit.id);
        const nextOrgUnits = exists
            ? current.filter((entry) => entry.id !== unit.id)
            : [...current, { id: unit.id, name: unit.displayName ?? unit.id, path: unit.path, level: unit.level } as OrgUnitReference];
        updateScope({ ...scope, orgUnits: nextOrgUnits });
    };

    const handleProgramSelect = (event: React.ChangeEvent<HTMLSelectElement>) => {
        const nextId = event.target.value;
        if (!nextId) {
            handleChange({ programRef: null });
            return;
        }
        const match = programOptions.find((program) => program.id === nextId);
        handleChange({ programRef: { id: nextId, name: match?.displayName ?? nextId } });
    };

    const missingProgram = !schema.programRef?.id;
    const missingOrgScope = !hasOrgUnitAssignments(scope);
    const selectionSummary = `${scope.levelIds?.length ?? 0} level(s), ${scope.orgUnits?.length ?? 0} org unit(s)`;

    const orgUnitIndent = (unit: OrgUnitOption): number => {
        const depth = (unit.path ?? '').split('/').filter(Boolean).length - 1; // subtract root marker
        return Math.max(0, depth - 1) * 12;
    };

    return (
        <div className="form-meta">
            <div>
                <label htmlFor="form-name">Form name</label>
                <input
                    id="form-name"
                    type="text"
                    value={schema.name}
                    onChange={(event) => handleChange({ name: event.target.value })}
                />
            </div>
            <div>
                <label htmlFor="form-description">Description</label>
                <textarea
                    id="form-description"
                    value={schema.description ?? ''}
                    onChange={(event) => handleChange({ description: event.target.value })}
                />
            </div>
            <div className="form-meta__inline">
                <label htmlFor="form-version">Version</label>
                <input
                    id="form-version"
                    type="number"
                    min={1}
                    value={schema.version}
                    onChange={(event) => handleChange({ version: Number(event.target.value) || 1 })}
                />
                <label htmlFor="form-id">Schema ID</label>
                <input id="form-id" type="text" value={schema.id} onChange={(event) => handleChange({ id: event.target.value })} />
            </div>
            <section className="form-meta__scope">
                <header>
                    <div>
                        <h3>DHIS2 targeting</h3>
                        <p>Specify where this form can run. Program + at least one organisation scope is required.</p>
                    </div>
                    <span className="form-meta__selection-count">{selectionSummary}</span>
                </header>
                <div className="form-meta__scope-grid">
                    <article>
                        <label htmlFor="form-program">Program *</label>
                        {metaLoading ? (
                            <p className="form-meta__hint">Loading programs…</p>
                        ) : metaError ? (
                            <p className="form-meta__validation">Unable to load programs.</p>
                        ) : programOptions.length ? (
                            <select id="form-program" value={schema.programRef?.id ?? ''} onChange={handleProgramSelect}>
                                <option value="">Select a DHIS2 program…</option>
                                {programOptions.map((program) => (
                                    <option key={program.id} value={program.id}>
                                        {program.displayName ?? program.id}
                                    </option>
                                ))}
                            </select>
                        ) : (
                            <p className="form-meta__validation">No programs available for your user.</p>
                        )}
                        {missingProgram && <p className="form-meta__validation">Program assignment required.</p>}
                    </article>
                    <article>
                        <label>Allowed org unit levels</label>
                        {metaLoading ? (
                            <p className="form-meta__hint">Loading levels…</p>
                        ) : metaError ? (
                            <p className="form-meta__validation">Unable to load organisation unit levels.</p>
                        ) : orgUnitLevels.length ? (
                            <div className="form-meta__checkbox-list">
                                {orgUnitLevels.map((level) => (
                                    <label key={level.id}>
                                        <input
                                            type="checkbox"
                                            checked={scope.levelIds?.includes(level.level) ?? false}
                                            onChange={() => toggleLevel(level.level)}
                                        />
                                        L{level.level}: {level.displayName ?? level.id}
                                    </label>
                                ))}
                            </div>
                        ) : (
                            <p className="form-meta__hint">No org unit level metadata found.</p>
                        )}
                    </article>
                    <article>
                        <label htmlFor="org-filter">Specific organisation units</label>
                        <input
                            id="org-filter"
                            type="text"
                            placeholder="Search by name or ID"
                            value={orgUnitFilter}
                            onChange={(event) => setOrgUnitFilter(event.target.value)}
                        />
                        {metaLoading ? (
                            <p className="form-meta__hint">Loading organisation units…</p>
                        ) : metaError ? (
                            <p className="form-meta__validation">Unable to load organisation units.</p>
                        ) : orgUnitOptions.length ? (
                            <div className="form-meta__org-list">
                                {filteredOrgUnits.map((unit) => (
                                    <label key={unit.id} style={{ paddingLeft: orgUnitIndent(unit) }}>
                                        <input
                                            type="checkbox"
                                            checked={selectedOrgIds.has(unit.id)}
                                            onChange={() => toggleOrgUnit(unit)}
                                        />
                                        <span>{unit.displayName ?? unit.id}</span>
                                        <small>L{unit.level ?? '?'} · {unit.id}</small>
                                    </label>
                                ))}
                                {!filteredOrgUnits.length && (
                                    <p className="form-meta__hint">No organisation units match “{orgUnitFilter}”.</p>
                                )}
                            </div>
                        ) : (
                            <p className="form-meta__hint">No organisation units available.</p>
                        )}
                    </article>
                </div>
                {missingOrgScope && (
                    <p className="form-meta__validation">Select at least one org unit level or specific org unit.</p>
                )}
            </section>
        </div>
    );
};

interface NodeInspectorProps {
    node: FormNode | undefined;
    onRemove: (nodeId: string) => void;
}

const NodeInspector = ({ node, onRemove }: NodeInspectorProps): ReactElement => {
    const dispatch = useSchemaDispatch();

    if (!node) {
        return (
            <aside className="inspector-panel">
                <h2>Inspector</h2>
                <p>Select a field, section, matrix, or repeat group to edit its properties.</p>
            </aside>
        );
    }

    const updateNode = (changes: Partial<FormNode>) => {
        dispatch(schemaActions.updateNode(node.id, changes));
    };

    const updateMapping = (updates: Partial<NonNullable<FieldNode['dhis2Mapping']>>) => {
        updateNode({ dhis2Mapping: { ...node.dhis2Mapping, ...updates } as FormNode['dhis2Mapping'] });
    };

    const fieldOptionsText =
        node.type === 'field'
            ? (node.options ?? []).map((opt) => `${opt.value}|${opt.label}`).join('\n')
            : '';

    const handleFieldOptionsChange = (text: string) => {
        if (node.type !== 'field') {
            return;
        }
        const rows = text
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line, idx) => {
                const [value, label] = line.split('|').map((part) => part.trim());
                const safeValue = value || `option_${idx + 1}`;
                return { value: safeValue, label: label || safeValue };
            });
        updateNode({ options: rows } as Partial<FormNode>);
    };

    return (
        <aside className="inspector-panel">
            <div className="inspector-header">
                <div>
                    <h2>{node.label || 'Untitled node'}</h2>
                    <span className="inspector-type">{node.type === 'field' ? `${node.fieldKind} field` : node.type}</span>
                </div>
                <button type="button" className="ghost" onClick={() => onRemove(node.id)}>
                    Delete
                </button>
            </div>
            <label htmlFor="node-label">Display label</label>
            <input
                id="node-label"
                type="text"
                value={node.label}
                onChange={(event) => updateNode({ label: event.target.value })}
            />

            {node.type === 'field' && (
                <>
                    <label htmlFor="field-kind">Field type</label>
                    <select
                        id="field-kind"
                        value={node.fieldKind}
                        onChange={(event) => {
                            const nextKind = event.target.value as FieldKind;
                            updateNode({
                                fieldKind: nextKind,
                                dhis2Mapping: {
                                    ...node.dhis2Mapping,
                                    valueType: fieldKindToValueType[nextKind],
                                },
                            } as Partial<FormNode>);
                        }}
                    >
                        {Object.keys(fieldKindToValueType).map((kind) => (
                            <option key={kind} value={kind}>
                                {kind}
                            </option>
                        ))}
                    </select>

                    <label htmlFor="value-type">DHIS2 value type</label>
                    <select
                        id="value-type"
                        value={node.dhis2Mapping?.valueType ?? fieldKindToValueType[node.fieldKind]}
                        onChange={(event) => updateMapping({ valueType: event.target.value as ValueType })}
                    >
                        {VALUE_TYPE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                                {option.label}
                            </option>
                        ))}
                    </select>

                    {(node.fieldKind === 'select' || node.fieldKind === 'multiSelect') && (
                        <>
                            <label htmlFor="field-options">Options (value|label per line)</label>
                            <textarea
                                id="field-options"
                                value={fieldOptionsText}
                                placeholder="code|Label"
                                onChange={(event) => handleFieldOptionsChange(event.target.value)}
                            />
                        </>
                    )}

                    <label htmlFor="default-value">Default value</label>
                    <input
                        id="default-value"
                        type="text"
                        value={(node.defaultValue as string | number | undefined) ?? ''}
                        onChange={(event) => updateNode({ defaultValue: event.target.value } as Partial<FormNode>)}
                    />

                    <label htmlFor="field-column-span">Column span (1-12)</label>
                    <input
                        id="field-column-span"
                        type="number"
                        min={1}
                        max={12}
                        value={node.columnSpan ?? 12}
                        onChange={(event) => {
                            const raw = Number(event.target.value);
                            const span = Number.isFinite(raw) ? Math.min(12, Math.max(1, raw)) : 12;
                            updateNode({ columnSpan: span } as Partial<FormNode>);
                        }}
                    />
                    <p className="inspector-hint">12 spans the full row, 6 allows two fields per row, 4 allows three.</p>

                    <fieldset className="inspector-fieldset">
                        <legend>DHIS2 mapping</legend>
                        <label htmlFor="element-id">Data element ID</label>
                        <input
                            id="element-id"
                            type="text"
                            value={node.dhis2Mapping?.elementId ?? ''}
                            onChange={(event) => updateMapping({ elementId: event.target.value })}
                        />
                        <label htmlFor="attribute-id">Tracked entity attribute</label>
                        <input
                            id="attribute-id"
                            type="text"
                            value={node.dhis2Mapping?.attributeId ?? ''}
                            onChange={(event) => updateMapping({ attributeId: event.target.value })}
                        />
                    </fieldset>
                </>
            )}

            {node.type === 'container' && (
                <>
                    <label htmlFor="container-kind">Layout style</label>
                    <select
                        id="container-kind"
                        value={node.containerKind}
                        onChange={(event) =>
                            updateNode({ containerKind: event.target.value as ContainerNode['containerKind'] })
                        }
                    >
                        <option value="panel">Section</option>
                        <option value="tab">Tab</option>
                        <option value="accordion">Accordion</option>
                    </select>
                    <p className="inspector-hint">Add children by selecting this container and picking items from the palette.</p>
                </>
            )}

            {node.type === 'repeat' && (
                <>
                    <label htmlFor="min-occurrences">Minimum entries</label>
                    <input
                        id="min-occurrences"
                        type="number"
                        min={0}
                        value={node.minOccurrences ?? 0}
                        onChange={(event) => updateNode({ minOccurrences: Number(event.target.value) } as Partial<FormNode>)}
                    />
                    <label htmlFor="max-occurrences">Maximum entries</label>
                    <input
                        id="max-occurrences"
                        type="number"
                        min={node.minOccurrences ?? 0}
                        value={node.maxOccurrences ?? ''}
                        onChange={(event) =>
                            updateNode({ maxOccurrences: event.target.value ? Number(event.target.value) : undefined } as Partial<FormNode>)
                        }
                    />
                    <p className="inspector-hint">Repeatable groups can contain their own layout and field nodes.</p>
                </>
            )}

            {node.type === 'matrix' && <MatrixEditor node={node} onUpdate={updateNode} />}
        </aside>
    );
};

interface MatrixEditorProps {
    node: MatrixNode;
    onUpdate: (changes: Partial<FormNode>) => void;
}

const MatrixEditor = ({ node, onUpdate }: MatrixEditorProps): ReactElement => {
    const patternTemplate = node.patternTemplate ?? DEFAULT_MATRIX_PATTERN;

    const updateAxis = (axis: 'rows' | 'columns', nextAxis: MatrixAxis[]): void => {
        const nextRows = axis === 'rows' ? nextAxis : node.rows;
        const nextColumns = axis === 'columns' ? nextAxis : node.columns;
        const nextMappings = reconcileMatrixMappings(nextRows, nextColumns, node.cellMappings, node.cellValueType);
        onUpdate({ [axis]: nextAxis, cellMappings: nextMappings } as Partial<FormNode>);
    };

    const handleAxisChange = (axis: 'rows' | 'columns', index: number, changes: Partial<MatrixAxis>) => {
        const next = [...node[axis]];
        next[index] = { ...next[index], ...changes } as MatrixAxis;
        updateAxis(axis, next);
    };

    const appendAxis = (axis: 'rows' | 'columns') => {
        const next = [...node[axis], DEFAULT_MATRIX_AXIS()];
        updateAxis(axis, next);
    };

    const removeAxis = (axis: 'rows' | 'columns', index: number) => {
        if (node[axis].length <= 1) {
            return;
        }
        const next = node[axis].filter((_, idx) => idx !== index);
        updateAxis(axis, next);
    };

    const handleCellMappingChange = (rowId: string, columnId: string, updates: Partial<Dhis2Mapping>) => {
        const key = matrixCellKey(rowId, columnId);
        const existing = node.cellMappings[key] ?? { valueType: node.cellValueType };
        const next = {
            ...node.cellMappings,
            [key]: { ...existing, ...updates, valueType: existing.valueType ?? node.cellValueType },
        };
        onUpdate({ cellMappings: next } as Partial<FormNode>);
    };

    const handleMatrixValueTypeChange = (nextValue: ValueType) => {
        const remapped: Record<string, Dhis2Mapping> = {};
        Object.entries(node.cellMappings).forEach(([key, mapping]) => {
            remapped[key] = { ...mapping, valueType: nextValue };
        });
        const ensured = reconcileMatrixMappings(node.rows, node.columns, remapped, nextValue);
        onUpdate({ cellValueType: nextValue, cellMappings: ensured } as Partial<FormNode>);
    };

    const handleGeneratePattern = () => {
        const template = patternTemplate.trim();
        if (!template) {
            return;
        }
        const next = { ...node.cellMappings };
        node.rows.forEach((row) => {
            node.columns.forEach((column) => {
                const key = matrixCellKey(row.id, column.id);
                const current = next[key] ?? { valueType: node.cellValueType };
                const elementId = template
                    .replace(/\{rowCode\}/gi, row.code ?? '')
                    .replace(/\{rowLabel\}/gi, row.label ?? '')
                    .replace(/\{columnCode\}/gi, column.code ?? '')
                    .replace(/\{columnLabel\}/gi, column.label ?? '');
                next[key] = { ...current, elementId };
            });
        });
        onUpdate({ cellMappings: next } as Partial<FormNode>);
    };

    return (
        <div className="matrix-editor">
            <h3>Matrix configuration</h3>
            <label htmlFor="matrix-mode">Value mapping</label>
            <select
                id="matrix-mode"
                value={node.mappingMode}
                onChange={(event) => onUpdate({ mappingMode: event.target.value as MatrixNode['mappingMode'] })}
            >
                <option value="pattern">Pattern template</option>
                <option value="explicit">Explicit per cell</option>
            </select>
            <label htmlFor="matrix-value-type">DHIS2 value type</label>
            <select
                id="matrix-value-type"
                value={node.cellValueType}
                onChange={(event) => handleMatrixValueTypeChange(event.target.value as ValueType)}
            >
                {VALUE_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </select>
            {node.mappingMode === 'pattern' && (
                <>
                    <label htmlFor="matrix-pattern">Pattern template</label>
                    <input
                        id="matrix-pattern"
                        type="text"
                        value={patternTemplate}
                        onChange={(event) => onUpdate({ patternTemplate: event.target.value } as Partial<FormNode>)}
                    />
                    <p className="inspector-hint">Use placeholders like {'{rowCode}'}, {'{rowLabel}'}, {'{columnCode}'}, {'{columnLabel}'}</p>
                    <button type="button" className="ghost" onClick={handleGeneratePattern}>
                        Apply pattern to cells
                    </button>
                </>
            )}
            <label className="inspector-hint" htmlFor="matrix-bulk">
                <input
                    id="matrix-bulk"
                    type="checkbox"
                    checked={node.allowBulkPaste}
                    onChange={(event) => onUpdate({ allowBulkPaste: event.target.checked } as Partial<FormNode>)}
                />
                &nbsp;Allow spreadsheet-style paste
            </label>
            <div className="matrix-axis-list">
                <h4>Rows</h4>
                {node.rows.map((row, index) => (
                    <div key={row.id} className="matrix-axis-item">
                        <input
                            type="text"
                            value={row.label}
                            placeholder="Label"
                            onChange={(event) => handleAxisChange('rows', index, { label: event.target.value })}
                        />
                        <input
                            type="text"
                            value={row.code}
                            placeholder="Code"
                            onChange={(event) => handleAxisChange('rows', index, { code: event.target.value })}
                        />
                        <button type="button" onClick={() => removeAxis('rows', index)} disabled={node.rows.length <= 1}>
                            ✕
                        </button>
                    </div>
                ))}
                <button type="button" className="ghost" onClick={() => appendAxis('rows')}>
                    + Add row
                </button>
            </div>
            <div className="matrix-axis-list">
                <h4>Columns</h4>
                {node.columns.map((column, index) => (
                    <div key={column.id} className="matrix-axis-item">
                        <input
                            type="text"
                            value={column.label}
                            placeholder="Label"
                            onChange={(event) => handleAxisChange('columns', index, { label: event.target.value })}
                        />
                        <input
                            type="text"
                            value={column.code}
                            placeholder="Code"
                            onChange={(event) => handleAxisChange('columns', index, { code: event.target.value })}
                        />
                        <button type="button" onClick={() => removeAxis('columns', index)} disabled={node.columns.length <= 1}>
                            ✕
                        </button>
                    </div>
                ))}
                <button type="button" className="ghost" onClick={() => appendAxis('columns')}>
                    + Add column
                </button>
            </div>
            <div>
                <h4>Cell mappings</h4>
                <table className="matrix-mapping-table">
                    <thead>
                        <tr>
                            <th />
                            {node.columns.map((column) => (
                                <th key={column.id}>{column.label}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {node.rows.map((row) => (
                            <tr key={row.id}>
                                <th>{row.label}</th>
                                {node.columns.map((column) => {
                                    const key = matrixCellKey(row.id, column.id);
                                    const mapping = node.cellMappings[key] ?? { valueType: node.cellValueType };
                                    return (
                                        <td key={key}>
                                            <input
                                                type="text"
                                                placeholder="Data element ID"
                                                value={mapping.elementId ?? ''}
                                                onChange={(event) =>
                                                    handleCellMappingChange(row.id, column.id, {
                                                        elementId: event.target.value || undefined,
                                                    })
                                                }
                                            />
                                            <input
                                                type="text"
                                                placeholder="Tracked attribute ID"
                                                value={mapping.attributeId ?? ''}
                                                onChange={(event) =>
                                                    handleCellMappingChange(row.id, column.id, {
                                                        attributeId: event.target.value || undefined,
                                                    })
                                                }
                                            />
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export const SchemaWorkbench = (): ReactElement => {
    const persistenceAdapter = useMemo(() => createLocalStorageAdapter(), []);

    return (
        <SchemaProvider persistenceAdapter={persistenceAdapter}>
            <div className="workbench-shell">
                <SchemaWorkbenchShell />
                <AppFooter />
            </div>
        </SchemaProvider>
    );
};

