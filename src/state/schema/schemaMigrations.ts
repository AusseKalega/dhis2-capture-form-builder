import { Dhis2Mapping, FormSchema, MatrixNode, ValueType } from './schemaTypes';

export interface SchemaMigration {
    fromVersion: number;
    toVersion: number;
    description?: string;
    run: (schema: FormSchema) => FormSchema;
}

const migrations: SchemaMigration[] = [];

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

export const registerMigration = (migration: SchemaMigration): void => {
    migrations.push(migration);
};

registerMigration({
    fromVersion: 1,
    toVersion: 2,
    description: 'Track DHIS2 metadata per matrix cell',
    run: (schema) => {
        const working = clone(schema);
        Object.values(working.nodes).forEach((node) => {
            if (node.type !== 'matrix') {
                return;
            }
            const matrix = node as MatrixNode;
            const defaultValueType: ValueType = matrix.cellValueType ?? 'TEXT';
            matrix.cellValueType = defaultValueType;
            const existing = (matrix.cellMappings ?? {}) as Record<string, unknown>;
            const upgraded: Record<string, Dhis2Mapping> = {};
            Object.entries(existing).forEach(([key, value]) => {
                if (typeof value === 'string') {
                    upgraded[key] = { valueType: defaultValueType, elementId: value };
                    return;
                }
                if (value && typeof value === 'object') {
                    const partial = value as Partial<Dhis2Mapping>;
                    upgraded[key] = {
                        valueType: partial.valueType ?? defaultValueType,
                        elementId: partial.elementId,
                        attributeId: partial.attributeId,
                        programStageId: partial.programStageId,
                        trackedEntityAttributeId: partial.trackedEntityAttributeId,
                    };
                    return;
                }
                upgraded[key] = { valueType: defaultValueType };
            });
            const expectedKeys = new Set<string>();
            matrix.rows.forEach((row) => {
                matrix.columns.forEach((column) => {
                    const key = `${row.id}:${column.id}`;
                    expectedKeys.add(key);
                    if (!upgraded[key]) {
                        upgraded[key] = { valueType: defaultValueType };
                    }
                });
            });
            Object.keys(upgraded).forEach((key) => {
                if (!expectedKeys.has(key)) {
                    delete upgraded[key];
                }
            });
            matrix.cellMappings = upgraded;
            matrix.patternTemplate = matrix.patternTemplate || '{rowCode}_{columnCode}';
        });
        return working;
    },
});

registerMigration({
    fromVersion: 2,
    toVersion: 3,
    description: 'Ensure schema captures program/org scope metadata',
    run: (schema) => {
        const working = clone(schema);
        if (working.programRef === undefined) {
            working.programRef = null;
        }
        if (!working.orgUnitScope) {
            working.orgUnitScope = { levelIds: [], orgUnits: [] };
        } else {
            working.orgUnitScope.levelIds = working.orgUnitScope.levelIds ?? [];
            working.orgUnitScope.orgUnits = working.orgUnitScope.orgUnits ?? [];
        }
        return working;
    },
});

const getOrderedMigrations = (): SchemaMigration[] =>
    [...migrations].sort((a, b) => {
        if (a.fromVersion === b.fromVersion) {
            return a.toVersion - b.toVersion;
        }
        return a.fromVersion - b.fromVersion;
    });

export const runMigrations = (
    schema: FormSchema,
    targetVersion?: number
): { schema: FormSchema; applied: SchemaMigration[] } => {
    if (!schema) {
        return { schema, applied: [] };
    }

    const ordered = getOrderedMigrations();
    const applied: SchemaMigration[] = [];
    let working = clone(schema);
    let currentVersion = working.version;
    const finalTarget = targetVersion ?? ordered.at(-1)?.toVersion ?? currentVersion;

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

    return { schema: working, applied };
};

export const createNoopMigration = (version: number, description?: string): SchemaMigration => ({
    fromVersion: version,
    toVersion: version,
    description,
    run: (schema) => schema,
});
