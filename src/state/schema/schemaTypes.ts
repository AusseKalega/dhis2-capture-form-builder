export type ValueType =
    | 'TEXT'
    | 'LONG_TEXT'
    | 'NUMBER'
    | 'INTEGER'
    | 'PERCENTAGE'
    | 'BOOLEAN'
    | 'DATE'
    | 'DATETIME'
    | 'FILE_RESOURCE'
    | 'GEOJSON';

export type FieldKind =
    | 'text'
    | 'number'
    | 'date'
    | 'select'
    | 'multiSelect'
    | 'boolean'
    | 'textarea'
    | 'file'
    | 'geolocation';

export type ContainerKind = 'panel' | 'tab' | 'accordion' | 'repeatGroup';
export type MatrixMappingMode = 'explicit' | 'pattern';

export interface Dhis2Mapping {
    elementId?: string;
    attributeId?: string;
    valueType: ValueType;
    programStageId?: string;
    trackedEntityAttributeId?: string;
}

export interface RuleConfig {
    id: string;
    name: string;
    expression: string;
    description?: string;
    effects: Array<'SHOW' | 'HIDE' | 'ENABLE' | 'DISABLE' | 'SET_VALUE' | 'TRIGGER_VALIDATION'>;
}

export interface ValidatorConfig {
    id: string;
    severity: 'warning' | 'error';
    message: string;
    predicate: string; // expression evaluated in rule engine context
    scope: 'field' | 'matrixCell' | 'row' | 'form';
}

export interface BaseNode {
    id: string;
    type: 'field' | 'container' | 'matrix' | 'repeat';
    label: string;
    dhis2Mapping?: Dhis2Mapping;
    rules?: RuleConfig[];
    validators?: ValidatorConfig[];
    meta?: Record<string, unknown>;
}

export interface FieldNode extends BaseNode {
    type: 'field';
    fieldKind: FieldKind;
    defaultValue?: unknown;
    options?: Array<{ value: string; label: string }>;
    columnSpan?: number; // 1-12 columns to control layout width
}

export interface ContainerNode extends BaseNode {
    type: 'container';
    containerKind: ContainerKind;
    children: string[];
    repeatContextId?: string;
}

export interface MatrixAxis {
    id: string;
    code: string;
    label: string;
    meta?: Record<string, unknown>;
}

export interface MatrixNode extends BaseNode {
    type: 'matrix';
    rows: MatrixAxis[];
    columns: MatrixAxis[];
    mappingMode: MatrixMappingMode;
    cellValueType: ValueType;
    cellMappings: Record<string, Dhis2Mapping>; // `${rowId}:${columnId}` => DHIS2 binding metadata
    patternTemplate?: string; // e.g. {rowCode}_{columnCode}
    allowBulkPaste: boolean;
}

export interface RepeatGroupNode extends BaseNode {
    type: 'repeat';
    minOccurrences?: number;
    maxOccurrences?: number;
    childIds: string[];
    matrixTemplates?: string[];
}

export type FormNode = FieldNode | ContainerNode | MatrixNode | RepeatGroupNode;

export interface ProgramReference {
    id: string;
    name?: string;
}

export interface OrgUnitReference {
    id: string;
    name?: string;
    path?: string;
    level?: number;
}

export interface OrgUnitScope {
    levelIds?: number[];
    orgUnits?: OrgUnitReference[];
}

export interface FormSchema {
    id: string;
    name: string;
    version: number;
    description?: string;
    rootNodeIds: string[];
    nodes: Record<string, FormNode>;
    createdAt: string;
    createdBy: string;
    updatedAt: string;
    updatedBy: string;
    metadata?: Record<string, unknown>;
    programRef?: ProgramReference | null;
    orgUnitScope?: OrgUnitScope | null;
}

export interface SchemaHistoryEntry {
    schema: FormSchema;
    timestamp: string;
    message?: string;
    userId?: string;
}

export interface SchemaSnapshot {
    id: string;
    label: string;
    schema: FormSchema;
    createdAt: string;
    createdBy?: string;
}

export interface SchemaState {
    activeSchema: FormSchema | null;
    past: SchemaHistoryEntry[];
    future: SchemaHistoryEntry[];
    snapshots: SchemaSnapshot[];
    migrationVersion: number;
    isDirty: boolean;
    loading: boolean;
    error?: string;
}
