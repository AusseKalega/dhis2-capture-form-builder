import React, { Fragment, ReactElement, useEffect, useMemo, useState } from 'react';
import { useDataEngine } from '@dhis2/app-runtime';
import { createLocalStorageAdapter } from '../state/schema/schemaPersistence';
import {
    ContainerNode,
    FieldNode,
    FormNode,
    FormSchema,
    MatrixNode,
    RepeatGroupNode,
} from '../state/schema/schemaTypes';
import './SchemaPreview.css';
import { AppFooter } from './AppFooter';
import { runMigrations } from '../state/schema/schemaMigrations';
import { OrgSelection, orgScopeMatchesSelection } from '../state/schema/schemaGuards';

interface FormValueMap {
    [nodeId: string]: unknown;
}

const adapter = createLocalStorageAdapter();
const FORMS_COLLECTION_KEY = 'captureFormBuilder.forms';
const createOccurrenceId = (): string => `occ-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const parseFormsCollection = (): FormSchema[] => {
    if (typeof window === 'undefined' || !window.localStorage) {
        return [];
    }
    const raw = window.localStorage.getItem(FORMS_COLLECTION_KEY);
    if (!raw) {
        return [];
    }
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as FormSchema[]) : [];
    } catch (error) {
        console.warn('Unable to parse stored forms collection', error);
        return [];
    }
};

const upgradeSchema = (schema: FormSchema | null): FormSchema | null => {
    if (!schema) {
        return null;
    }
    const { schema: migrated } = runMigrations(schema);
    return migrated;
};

const loadSchemaById = async (formId: string | null): Promise<FormSchema | null> => {
    if (formId) {
        const collection = parseFormsCollection();
        const match = collection.find((entry) => entry.id === formId);
        if (match) {
            return upgradeSchema(match);
        }
    }
    const persisted = await adapter.load();
    return upgradeSchema(persisted);
};

export const SchemaPreview = (): ReactElement => {
    const [schema, setSchema] = useState<FormSchema | null>(null);
    const [values, setValues] = useState<FormValueMap>({});
    const [repeatInstances, setRepeatInstances] = useState<Record<string, string[]>>({});
    const [loading, setLoading] = useState(true);
    const [submitMessage, setSubmitMessage] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const engine = useDataEngine();
    const searchParams = useMemo(() => new URLSearchParams(window.location.search), []);
    const requestedFormId = searchParams.get('formId');
    const selectedProgramId = searchParams.get('programId') ?? undefined;
    const selectedProgramName = searchParams.get('programName') ?? undefined;
    const selectedOrgUnitId = searchParams.get('orgUnitId') ?? undefined;
    const selectedOrgUnitName = searchParams.get('orgUnitName') ?? undefined;
    const selectedOrgUnitPath = searchParams.get('orgUnitPath') ?? undefined;
    const selectedOrgUnitLevelParam = searchParams.get('orgUnitLevel');
    const selectionFromParams = useMemo<OrgSelection | undefined>(() => {
        if (!selectedOrgUnitId) {
            return undefined;
        }
        const parsedLevel = selectedOrgUnitLevelParam ? Number(selectedOrgUnitLevelParam) : undefined;
        return {
            id: selectedOrgUnitId,
            name: selectedOrgUnitName ?? undefined,
            path: selectedOrgUnitPath ?? undefined,
            level: Number.isFinite(parsedLevel) ? parsedLevel : undefined,
        };
    }, [selectedOrgUnitId, selectedOrgUnitLevelParam, selectedOrgUnitName, selectedOrgUnitPath]);
    const [orgSelection, setOrgSelection] = useState<OrgSelection | undefined>(selectionFromParams);
    const [selectionNote, setSelectionNote] = useState<string | null>(null);
    const [selectionResolving, setSelectionResolving] = useState(false);

    const buildValueKey = (nodeId: string, scopePrefix?: string): string =>
        scopePrefix ? `${scopePrefix}:${nodeId}` : nodeId;

    const buildRepeatScope = (scopePrefix: string | undefined, repeatId: string, occurrenceId: string): string =>
        scopePrefix ? `${scopePrefix}:${repeatId}:${occurrenceId}` : `${repeatId}:${occurrenceId}`;

    useEffect(() => {
        let isMounted = true;
        loadSchemaById(requestedFormId)
            .then((persisted) => {
                if (!isMounted) {
                    return;
                }
                setSchema(persisted);
                if (persisted) {
                    const seededValues: FormValueMap = {};
                    Object.values(persisted.nodes).forEach((node) => {
                        if (node.type === 'field' && node.defaultValue !== undefined) {
                            seededValues[node.id] = node.defaultValue;
                        }
                    });
                    setValues(seededValues);
                    const repeats: Record<string, string[]> = {};
                    Object.values(persisted.nodes).forEach((node) => {
                        if (node.type === 'repeat') {
                            const minCount = Math.max(1, node.minOccurrences ?? 1);
                            repeats[node.id] = Array.from({ length: minCount }, () => createOccurrenceId());
                        }
                    });
                    setRepeatInstances(repeats);
                    return;
                }
                setValues({});
                setRepeatInstances({});
            })
            .finally(() => {
                if (isMounted) {
                    setLoading(false);
                }
            });
        return () => {
            isMounted = false;
        };
    }, [requestedFormId]);

    useEffect(() => {
        if (!schema) {
            return;
        }
        setRepeatInstances((prev) => {
            let changed = false;
            const next = { ...prev };
            Object.values(schema.nodes).forEach((node) => {
                if (node.type !== 'repeat') {
                    return;
                }
                if (!next[node.id] || next[node.id].length === 0) {
                    const minCount = Math.max(1, node.minOccurrences ?? 1);
                    next[node.id] = Array.from({ length: minCount }, () => createOccurrenceId());
                    changed = true;
                }
            });
            return changed ? next : prev;
        });
    }, [schema]);

    const handleValueChange = (valueKey: string, value: unknown) => {
        setValues((prev) => ({ ...prev, [valueKey]: value }));
    };

    const backToBuilderUrl = useMemo(() => {
        const url = new URL(window.location.href);
        url.searchParams.delete('mode');
        return url.toString();
    }, []);
    useEffect(() => {
        setOrgSelection(selectionFromParams);
        setSelectionNote(null);
    }, [selectionFromParams]);

    useEffect(() => {
        if (!selectedOrgUnitId) {
            setOrgSelection(undefined);
            return;
        }
        if (selectionFromParams?.path && selectionFromParams?.level !== undefined) {
            return;
        }
        let cancelled = false;
        const resolveOrgUnit = async () => {
            setSelectionResolving(true);
            try {
                const response = await engine.query({
                    orgUnit: {
                        resource: 'organisationUnits',
                        id: selectedOrgUnitId,
                        params: { fields: 'id,displayName,path,level' },
                    },
                });
                if (cancelled) {
                    return;
                }
                const orgUnit = response.orgUnit as { id: string; displayName?: string; path?: string; level?: number } | undefined;
                if (!orgUnit) {
                    throw new Error('No organisation unit returned');
                }
                setOrgSelection({
                    id: orgUnit.id,
                    name: orgUnit.displayName,
                    path: orgUnit.path,
                    level: orgUnit.level,
                });
                setSelectionNote(null);
            } catch (error) {
                if (cancelled) {
                    return;
                }
                console.error('Unable to resolve organisation unit metadata', error);
                setSelectionNote('Unable to resolve organisation unit metadata.');
            } finally {
                if (!cancelled) {
                    setSelectionResolving(false);
                }
            }
        };
        void resolveOrgUnit();
        return () => {
            cancelled = true;
        };
    }, [engine, selectedOrgUnitId, selectionFromParams]);

    const selectionMissing = !selectedProgramId || !selectedOrgUnitId;
    const scopeAligned = useMemo(() => {
        if (!schema || !selectedProgramId || !orgSelection) {
            return false;
        }
        if (schema.programRef?.id !== selectedProgramId) {
            return false;
        }
        return orgScopeMatchesSelection(schema.orgUnitScope, orgSelection);
    }, [schema, selectedProgramId, orgSelection]);

    const guardMessage = useMemo(() => {
        if (selectionMissing) {
            return 'Open the landing page and select a Program plus Organisation unit before entering data.';
        }
        if (!schema) {
            return 'Loading schema…';
        }
        if (!orgSelection) {
            return selectionResolving ? 'Validating organisation unit selection…' : selectionNote ?? 'Organisation unit details unavailable.';
        }
        if (!scopeAligned) {
            return 'This form is not configured for the selected Program / Organisation unit.';
        }
        return null;
    }, [selectionMissing, schema, orgSelection, selectionResolving, selectionNote, scopeAligned]);

    const readyForDataEntry = Boolean(schema && !guardMessage);
    const programLabel = selectedProgramName ?? schema?.programRef?.name ?? selectedProgramId ?? 'Not provided';
    const orgLabel = orgSelection?.name ?? orgSelection?.id ?? 'Not provided';

    const createSubmissionKey = (): string => `submission-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const handleSubmit = async () => {
        if (!schema || !readyForDataEntry || !selectedProgramId || !selectedOrgUnitId) {
            return;
        }
        const payload = {
            schemaId: schema.id,
            schemaName: schema.name,
            submittedAt: new Date().toISOString(),
            data: values,
            programId: selectedProgramId,
            organisationUnitId: selectedOrgUnitId,
        };
        const submissionKey = createSubmissionKey();
        setIsSubmitting(true);
        try {
            await engine.mutate({
                type: 'create',
                resource: `dataStore/capture-form-builder-submissions/${submissionKey}`,
                data: payload,
            });
            window.localStorage.setItem('captureFormBuilder.lastSubmission', JSON.stringify(payload));
            setSubmitMessage('Submission saved to DHIS2 data store.');
        } catch (error) {
            console.error('Failed to persist submission to DHIS2 data store', error);
            window.localStorage.setItem('captureFormBuilder.lastSubmission', JSON.stringify(payload));
            setSubmitMessage('DHIS2 save failed. Submission kept locally; please retry.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const addRepeatOccurrence = (node: RepeatGroupNode) => {
        setRepeatInstances((prev) => {
            const current = prev[node.id] ?? [];
            if (node.maxOccurrences && current.length >= node.maxOccurrences) {
                return prev;
            }
            return { ...prev, [node.id]: [...current, createOccurrenceId()] };
        });
    };

    const removeRepeatOccurrence = (node: RepeatGroupNode, occurrenceId: string) => {
        const minRequired = Math.max(1, node.minOccurrences ?? 1);
        let removed = false;
        setRepeatInstances((prev) => {
            const current = prev[node.id] ?? [];
            if (current.length <= minRequired) {
                return prev;
            }
            const nextList = current.filter((id) => id !== occurrenceId);
            if (nextList.length === current.length) {
                return prev;
            }
            removed = true;
            return { ...prev, [node.id]: nextList };
        });
        if (removed) {
            const prefix = `${node.id}:${occurrenceId}`;
            setValues((prev) => {
                const next = { ...prev };
                Object.keys(next).forEach((key) => {
                    if (key === prefix || key.startsWith(`${prefix}:`)) {
                        delete next[key];
                    }
                });
                return next;
            });
        }
    };

    const renderFieldInput = (node: FieldNode, valueKey: string): ReactElement => {
        const commonProps = {
            id: valueKey,
            name: valueKey,
            value: (values[valueKey] as string | number | undefined) ?? '',
            onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
                handleValueChange(valueKey, event.target.value),
        };

        switch (node.fieldKind) {
            case 'number':
                return <input type="number" {...commonProps} />;
            case 'date':
                return <input type="date" {...commonProps} />;
            case 'textarea':
                return <textarea {...commonProps} />;
            case 'select':
                return (
                    <select {...commonProps}>
                        <option value="">Select…</option>
                        {(node.options ?? []).map((option) => (
                            <option key={option.value} value={option.value}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                );
            case 'multiSelect':
                return (
                    <div className="preview-multiselect">
                        {(node.options ?? []).map((option) => {
                            const selectedValues = Array.isArray(values[valueKey]) ? (values[valueKey] as string[]) : [];
                            const selected = selectedValues.includes(option.value);
                            return (
                                <label key={option.value}>
                                    <input
                                        type="checkbox"
                                        checked={selected}
                                        onChange={(event) => {
                                            const current = [...selectedValues];
                                            if (event.target.checked) {
                                                current.push(option.value);
                                            } else {
                                                handleValueChange(
                                                    valueKey,
                                                    current.filter((val) => val !== option.value)
                                                );
                                                return;
                                            }
                                            handleValueChange(valueKey, current);
                                        }}
                                    />
                                    {option.label}
                                </label>
                            );
                        })}
                    </div>
                );
            case 'boolean':
                return (
                    <select {...commonProps}>
                        <option value="">Select…</option>
                        <option value="true">Yes</option>
                        <option value="false">No</option>
                    </select>
                );
            case 'file':
                return (
                    <input
                        type="file"
                        onChange={(event) => handleValueChange(valueKey, event.target.files?.[0]?.name ?? '')}
                    />
                );
            case 'geolocation':
                return (
                    <input
                        type="text"
                        placeholder="Lat,Lng or GeoJSON"
                        {...commonProps}
                        onChange={(event) => handleValueChange(valueKey, event.target.value)}
                    />
                );
            default:
                return <input type="text" {...commonProps} />;
        }
    };

    const renderMatrix = (node: MatrixNode, valueKeyBase: string): ReactElement => (
        <table className="preview-matrix">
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
                            const cellId = `${valueKeyBase}:${row.id}:${column.id}`;
                            const mappingKey = `${row.id}:${column.id}`;
                            const mapping = node.cellMappings[mappingKey];
                            const bindingLabel = mapping?.elementId
                                ? `Data element ${mapping.elementId}`
                                : mapping?.attributeId
                                  ? `Attribute ${mapping.attributeId}`
                                  : null;
                            return (
                                <td key={cellId}>
                                    <input
                                        type="text"
                                        value={(values[cellId] as string) ?? ''}
                                        onChange={(event) => handleValueChange(cellId, event.target.value)}
                                        data-dhis2-element={mapping?.elementId}
                                        data-dhis2-attribute={mapping?.attributeId}
                                    />
                                    {bindingLabel ? (
                                        <small className="preview-binding">{bindingLabel}</small>
                                    ) : (
                                        <small className="preview-binding preview-binding--warning">No DHIS2 mapping</small>
                                    )}
                                </td>
                            );
                        })}
                    </tr>
                ))}
            </tbody>
        </table>
    );

    const renderNode = (nodeId: string, scopePrefix?: string): ReactElement | null => {
        if (!schema) {
            return null;
        }
        const node = schema.nodes[nodeId];
        if (!node) {
            return null;
        }
        const elementKey = scopePrefix ? `${scopePrefix}:${node.id}` : node.id;
        switch (node.type) {
            case 'field': {
                const valueKey = buildValueKey(node.id, scopePrefix);
                const columnSpan = Math.min(Math.max(node.columnSpan ?? 12, 1), 12);
                return (
                    <div key={elementKey} className="preview-field" style={{ gridColumn: `span ${columnSpan}` }}>
                        <label htmlFor={valueKey}>{node.label}</label>
                        {renderFieldInput(node, valueKey)}
                    </div>
                );
            }
            case 'container':
                return (
                    <section key={elementKey} className="preview-section" style={{ gridColumn: 'span 12' }}>
                        <header>
                            <h3>{node.label}</h3>
                            <span>{node.containerKind === 'panel' ? 'Section' : node.containerKind}</span>
                        </header>
                        <div className="preview-grid">{node.children.map((childId) => renderNode(childId, scopePrefix))}</div>
                    </section>
                );
            case 'repeat': {
                const occurrences = repeatInstances[node.id] && repeatInstances[node.id].length
                    ? repeatInstances[node.id]
                    : Array.from({ length: Math.max(1, node.minOccurrences ?? 1) }, () => createOccurrenceId());
                const currentCount = occurrences.length;
                const minCount = Math.max(1, node.minOccurrences ?? 1);
                const maxCount = node.maxOccurrences ?? undefined;
                const disableAdd = maxCount ? currentCount >= maxCount : false;
                return (
                    <section key={elementKey} className="preview-repeat" style={{ gridColumn: 'span 12' }}>
                        <header>
                            <h3>{node.label}</h3>
                            <span>Repeatable group</span>
                        </header>
                        <p className="preview-hint">
                            Add or remove occurrences to mimic how DHIS2 renders repeatable sections at runtime.
                        </p>
                        <div className="preview-repeat-controls">
                            <button type="button" className="ghost" onClick={() => addRepeatOccurrence(node)} disabled={disableAdd}>
                                + Add occurrence
                            </button>
                            <span>
                                {currentCount} occurrence{currentCount === 1 ? '' : 's'}
                                {maxCount ? ` / max ${maxCount}` : ''}
                            </span>
                        </div>
                        <div className="repeat-occurrence-list">
                            {occurrences.map((occurrenceId, index) => {
                                const occurrenceScope = buildRepeatScope(scopePrefix, node.id, occurrenceId);
                                const canRemove = currentCount > minCount;
                                return (
                                    <div key={occurrenceId} className="repeat-occurrence">
                                        <div className="repeat-occurrence__header">
                                            <strong>Occurrence {index + 1}</strong>
                                            <button
                                                type="button"
                                                className="ghost"
                                                onClick={() => removeRepeatOccurrence(node, occurrenceId)}
                                                disabled={!canRemove}
                                            >
                                                Remove
                                            </button>
                                        </div>
                                        <div className="repeat-occurrence__body preview-grid">
                                            {node.childIds.map((childId) => renderNode(childId, occurrenceScope))}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                );
            }
            case 'matrix':
                return (
                    <section key={elementKey} className="preview-section" style={{ gridColumn: 'span 12' }}>
                        <header>
                            <h3>{node.label}</h3>
                            <span>Matrix</span>
                        </header>
                        {renderMatrix(node, buildValueKey(node.id, scopePrefix))}
                    </section>
                );
            default:
                return null;
        }
    };

    if (loading) {
        return (
            <div className="preview-page">
                <main className="preview-shell">
                    <div className="preview-header">Loading schema…</div>
                </main>
                <AppFooter />
            </div>
        );
    }

    if (!schema) {
        return (
            <div className="preview-page">
                <main className="preview-shell">
                    <div className="preview-header">
                        <h1>No saved schema available</h1>
                        <p>Create or load a schema in the builder, then click “Save & Launch in DHIS2”.</p>
                        <a className="preview-link" href={backToBuilderUrl}>
                            ← Back to builder
                        </a>
                    </div>
                </main>
                <AppFooter />
            </div>
        );
    }

    return (
        <div className="preview-page">
            <main className="preview-shell">
                <header className="preview-header">
                    <div>
                        <h1>{schema.name}</h1>
                        <p>
                            Schema ID {schema.id} · Version {schema.version}
                        </p>
                    </div>
                    <div className="preview-header__actions">
                        <a className="preview-link" href={backToBuilderUrl}>
                            ← Back to builder
                        </a>
                        <button type="button" className="ghost" onClick={() => adapter.clear().then(() => window.location.reload())}>
                            Clear saved schema
                        </button>
                    </div>
                </header>
                <section className="preview-context">
                    <div>
                        <span>Program</span>
                        <strong>{programLabel}</strong>
                    </div>
                    <div>
                        <span>Organisation unit</span>
                        <strong>{orgLabel}</strong>
                    </div>
                </section>
                <section className="preview-body">
                    {guardMessage && <p className="preview-guard">{guardMessage}</p>}
                    {readyForDataEntry && schema.rootNodeIds.length ? (
                        <div className="preview-grid">
                            {schema.rootNodeIds.map((nodeId) => (
                                <Fragment key={nodeId}>{renderNode(nodeId)}</Fragment>
                            ))}
                        </div>
                    ) : null}
                    {readyForDataEntry && !schema.rootNodeIds.length && <p>No nodes in this schema.</p>}
                </section>
                <footer className="preview-footer">
                    {submitMessage && <span className="preview-message">{submitMessage}</span>}
                    <button type="button" className="primary" onClick={handleSubmit} disabled={isSubmitting || !readyForDataEntry}>
                        {isSubmitting ? 'Saving…' : 'Save to DHIS2'}
                    </button>
                </footer>
            </main>
            <AppFooter />
        </div>
    );
};
