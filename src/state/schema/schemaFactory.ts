import { FormSchema } from './schemaTypes';

export const createEmptySchema = (overrides: Partial<FormSchema> = {}): FormSchema => {
    const now = new Date().toISOString();

    return {
        id: overrides.id ?? `schema-${Date.now()}`,
        name: overrides.name ?? 'Untitled Capture Form',
        version: overrides.version ?? 3,
        description: overrides.description,
        rootNodeIds: overrides.rootNodeIds ?? [],
        nodes: overrides.nodes ?? {},
        createdAt: overrides.createdAt ?? now,
        createdBy: overrides.createdBy ?? 'system',
        updatedAt: overrides.updatedAt ?? now,
        updatedBy: overrides.updatedBy ?? 'system',
        metadata: overrides.metadata ?? {},
        programRef: overrides.programRef ?? null,
        orgUnitScope: overrides.orgUnitScope ?? { levelIds: [], orgUnits: [] },
    };
};
