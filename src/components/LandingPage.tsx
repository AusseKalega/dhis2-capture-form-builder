import React, { ReactElement, useEffect, useMemo, useState } from 'react';
import { useDataQuery } from '@dhis2/app-runtime';
import './LandingPage.css';
import { AppFooter } from './AppFooter';
import { APP_NAME } from '../appMeta';
import { AccessSummary, UserSummary } from '../accessControl';
import { FormSchema } from '../state/schema/schemaTypes';
import { createLocalStorageAdapter } from '../state/schema/schemaPersistence';
import { hasOrgUnitAssignments, orgScopeMatchesSelection, OrgSelection } from '../state/schema/schemaGuards';
import { runMigrations } from '../state/schema/schemaMigrations';

const adapter = createLocalStorageAdapter();
const FORMS_COLLECTION_KEY = 'captureFormBuilder.forms';

type ProgramOption = { id: string; displayName?: string };
type OrgUnitOption = { id: string; displayName?: string; level?: number; path?: string; parent?: { id: string } };
type SelectionQueryResult = {
    programs?: { programs?: ProgramOption[] };
    orgUnits?: { organisationUnits?: OrgUnitOption[] };
};

interface OrgTreeNode extends OrgUnitOption {
    children: OrgTreeNode[];
}

const selectionQuery = {
    programs: {
        resource: 'programs',
        params: {
            paging: false,
            fields: 'id,displayName,programType',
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

const parentFromPath = (path?: string): string | null => {
    if (!path) {
        return null;
    }
    const parts = path.split('/').filter(Boolean);
    if (parts.length < 2) {
        return null;
    }
    return parts[parts.length - 2];
};

const buildOrgTree = (records: OrgUnitOption[]): OrgTreeNode[] => {
    const map = new Map<string, OrgTreeNode>();
    records.forEach((record) => {
        map.set(record.id, { ...record, children: [] });
    });
    const roots: OrgTreeNode[] = [];
    records.forEach((record) => {
        const node = map.get(record.id);
        if (!node) {
            return;
        }
        const parentId = record.parent?.id ?? parentFromPath(record.path);
        if (parentId && map.has(parentId)) {
            map.get(parentId)?.children.push(node);
        } else {
            roots.push(node);
        }
    });
    const sortNodes = (nodes: OrgTreeNode[]) => {
        nodes.sort((a, b) => (a.displayName ?? a.id).localeCompare(b.displayName ?? b.id));
        nodes.forEach((node) => sortNodes(node.children));
    };
    sortNodes(roots);
    return roots;
};

const buildOrgIndex = (records: OrgUnitOption[]): Map<string, OrgSelection> => {
    const index = new Map<string, OrgSelection>();
    records.forEach((record) => {
        if (record.id) {
            index.set(record.id, {
                id: record.id,
                level: record.level,
                path: record.path,
                name: record.displayName,
            });
        }
    });
    return index;
};

const upgradeSchema = (schema: FormSchema | null): FormSchema | null => {
    if (!schema) {
        return null;
    }
    const { schema: migrated } = runMigrations(schema);
    return migrated;
};

interface LandingPageProps {
    user?: UserSummary;
    access: AccessSummary;
    onNavigate: (mode: 'builder' | 'preview', params?: Record<string, string | undefined>) => void;
}

interface FormSummary {
    id: string;
    name: string;
    description?: string;
    version?: number;
    updatedAt?: string;
    programRef?: FormSchema['programRef'];
    orgUnitScope?: FormSchema['orgUnitScope'];
}

const summarizeForm = (schema: FormSchema): FormSummary => ({
    id: schema.id,
    name: schema.name,
    description: schema.description,
    version: schema.version,
    updatedAt: schema.updatedAt,
    programRef: schema.programRef,
    orgUnitScope: schema.orgUnitScope,
});

const parseCollection = (): FormSchema[] => {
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
        console.warn('Unable to parse cached forms collection', error);
        return [];
    }
};

export const LandingPage = ({ user, access, onNavigate }: LandingPageProps): ReactElement => {
    const [forms, setForms] = useState<FormSummary[]>([]);
    const [formsLoading, setFormsLoading] = useState(true);
    const [formsError, setFormsError] = useState<string | null>(null);
    const [showForms, setShowForms] = useState(false);
    const [selectedProgramId, setSelectedProgramId] = useState('');
    const [selectedOrgUnitId, setSelectedOrgUnitId] = useState('');
    const [expandedOrgNodes, setExpandedOrgNodes] = useState<Set<string>>(new Set());
    const { loading: scopeLoading, error: scopeError, data: scopeData } = useDataQuery(selectionQuery);
    const typedSelection = scopeData as SelectionQueryResult | undefined;
    const programOptions = typedSelection?.programs?.programs ?? [];
    const orgUnitRecords = typedSelection?.orgUnits?.organisationUnits ?? [];
    const orgTree = useMemo(() => buildOrgTree(orgUnitRecords ?? []), [orgUnitRecords]);
    const orgIndex = useMemo(() => buildOrgIndex(orgUnitRecords ?? []), [orgUnitRecords]);
    const selectedOrgUnit = selectedOrgUnitId ? orgIndex.get(selectedOrgUnitId) : undefined;

    useEffect(() => {
        let isMounted = true;
        const loadForms = async () => {
            setFormsError(null);
            setFormsLoading(true);
            try {
                const cached = parseCollection();
                if (cached.length) {
                    if (isMounted) {
                        const upgraded = cached
                            .map((schema) => upgradeSchema(schema))
                            .filter((value): value is FormSchema => Boolean(value));
                        setForms(upgraded.map(summarizeForm));
                    }
                    return;
                }
                const schema = await adapter.load();
                if (!isMounted) {
                    return;
                }
                const upgraded = upgradeSchema(schema);
                setForms(upgraded ? [summarizeForm(upgraded)] : []);
            } catch (error) {
                if (isMounted) {
                    setFormsError('Unable to load created forms from storage.');
                    console.error(error);
                }
            } finally {
                if (isMounted) {
                    setFormsLoading(false);
                }
            }
        };
        void loadForms();
        return () => {
            isMounted = false;
        };
    }, []);

    useEffect(() => {
        if (!orgTree.length) {
            return;
        }
        setExpandedOrgNodes((prev) => {
            if (prev.size) {
                return prev;
            }
            return new Set(orgTree.map((node) => node.id));
        });
    }, [orgTree]);

    useEffect(() => {
        if (programOptions.length === 1 && !selectedProgramId) {
            setSelectedProgramId(programOptions[0].id);
        }
    }, [programOptions, selectedProgramId]);

    const greeting = useMemo(() => {
        const name = user?.displayName ?? user?.id;
        return name ? `Hi ${name}, welcome back.` : `Welcome to ${APP_NAME}`;
    }, [user]);

    const toggleExpandedNode = (nodeId: string) => {
        setExpandedOrgNodes((prev) => {
            const next = new Set(prev);
            if (next.has(nodeId)) {
                next.delete(nodeId);
            } else {
                next.add(nodeId);
            }
            return next;
        });
    };

    const handleSelectOrgUnit = (node: OrgTreeNode) => {
        setSelectedOrgUnitId(node.id);
    };

    const assignedForms = useMemo(
        () => forms.filter((form) => form.programRef?.id && hasOrgUnitAssignments(form.orgUnitScope)),
        [forms]
    );
    const hiddenForms = Math.max(0, forms.length - assignedForms.length);
    const selectionReady = Boolean(selectedProgramId && selectedOrgUnit);
    const filteredForms = useMemo(() => {
        if (!selectionReady || !selectedOrgUnit) {
            return [];
        }
        return assignedForms.filter(
            (form) =>
                form.programRef?.id === selectedProgramId &&
                orgScopeMatchesSelection(form.orgUnitScope, selectedOrgUnit)
        );
    }, [assignedForms, selectedOrgUnit, selectedProgramId, selectionReady]);
    const selectedProgramLabel = selectedProgramId
        ? programOptions.find((program) => program.id === selectedProgramId)?.displayName ?? selectedProgramId
        : null;
    const selectedOrgLabel = selectedOrgUnit?.name ?? selectedOrgUnit?.id ?? null;
    const readyForDataEntry = Boolean(selectionReady);

    const handleShowForms = () => {
        if (!access.dataEntry.allowed) {
            return;
        }
        setShowForms((prev) => !prev);
    };

    const handleLaunchPreview = (formId: string) => {
        if (!readyForDataEntry) {
            return;
        }
        onNavigate('preview', {
            formId,
            programId: selectedProgramId,
            programName: selectedProgramLabel ?? undefined,
            orgUnitId: selectedOrgUnitId,
            orgUnitPath: selectedOrgUnit?.path,
            orgUnitLevel: selectedOrgUnit?.level ? String(selectedOrgUnit.level) : undefined,
            orgUnitName: selectedOrgUnit?.name,
        });
    };

    return (
        <div className="landing-page">
            <section className="landing-hero">
                <span className="landing-badge">Capture ready</span>
                <h1>{APP_NAME}</h1>
                <p>{greeting} Use the builder to craft DHIS2-ready capture forms or jump directly into data entry.</p>
            </section>

            <section className="landing-actions">
                <article className={`landing-card ${access.dataEntry.allowed ? '' : 'is-disabled'}`}>
                    <h2>Enter data</h2>
                    <p>Browse created forms and capture events using the preview runtime.</p>
                    <button type="button" onClick={handleShowForms} disabled={!access.dataEntry.allowed}>
                        {showForms ? 'Hide created forms' : 'Show created forms'}
                    </button>
                    {!access.dataEntry.allowed && <p className="landing-restriction">{access.dataEntry.reason}</p>}
                </article>
                <article className={`landing-card ${access.builder.allowed ? '' : 'is-disabled'}`}>
                    <h2>Design forms</h2>
                    <p>Create, organize, and publish capture schemas with drag-and-drop controls.</p>
                    <button type="button" onClick={() => onNavigate('builder')} disabled={!access.builder.allowed}>
                        Open Form Builder
                    </button>
                    {!access.builder.allowed && <p className="landing-restriction">{access.builder.reason}</p>}
                </article>
            </section>

            {showForms && (
                <section className="landing-form-list">
                    <header>
                        <div>
                            <h3>Data-entry scope</h3>
                            <p>Select a DHIS2 program and organisation unit to see matching forms.</p>
                        </div>
                        <span>
                            {selectionReady
                                ? `${filteredForms.length} matching form${filteredForms.length === 1 ? '' : 's'}`
                                : `${assignedForms.length} assignable form${assignedForms.length === 1 ? '' : 's'}`}
                        </span>
                    </header>
                    <div className="landing-form-list__scope">
                        <article>
                            <label htmlFor="landing-program">Program *</label>
                            {scopeLoading ? (
                                <p className="landing-status">Loading programs…</p>
                            ) : scopeError ? (
                                <p className="landing-status is-error">Unable to load programs.</p>
                            ) : programOptions.length ? (
                                <select
                                    id="landing-program"
                                    value={selectedProgramId}
                                    onChange={(event) => setSelectedProgramId(event.target.value)}
                                >
                                    <option value="">Select a program…</option>
                                    {programOptions.map((program) => (
                                        <option key={program.id} value={program.id}>
                                            {program.displayName ?? program.id}
                                        </option>
                                    ))}
                                </select>
                            ) : (
                                <p className="landing-status">No programs available.</p>
                            )}
                            {selectedProgramLabel && <p className="landing-hint">Selected: {selectedProgramLabel}</p>}
                        </article>
                        <article>
                            <div className="landing-org-header">
                                <label>Organisation units *</label>
                                {selectedOrgLabel && <span>{selectedOrgLabel}</span>}
                            </div>
                            {scopeLoading ? (
                                <p className="landing-status">Loading organisation units…</p>
                            ) : scopeError ? (
                                <p className="landing-status is-error">Unable to load organisation units.</p>
                            ) : (
                                <OrgUnitTree
                                    nodes={orgTree}
                                    expanded={expandedOrgNodes}
                                    selectedId={selectedOrgUnitId}
                                    onToggle={toggleExpandedNode}
                                    onSelect={handleSelectOrgUnit}
                                />
                            )}
                        </article>
                    </div>
                    {hiddenForms > 0 && (
                        <p className="landing-status landing-status--muted">
                            {hiddenForms} form{hiddenForms === 1 ? '' : 's'} hidden — assign a program and org scope in the builder to enable data entry.
                        </p>
                    )}
                    <div className="landing-form-results">
                        {formsLoading && <p className="landing-status">Loading forms…</p>}
                        {formsError && <p className="landing-status is-error">{formsError}</p>}
                        {!formsLoading && !formsError && !forms.length && (
                            <p className="landing-status">No forms found yet. Create one in the builder to see it here.</p>
                        )}
                        {!formsLoading && !formsError && forms.length > 0 && !assignedForms.length && (
                            <p className="landing-status">
                                Existing forms must be updated with Program and Organisation scope metadata before they appear here.
                            </p>
                        )}
                        {selectionReady && !formsLoading && !formsError && assignedForms.length > 0 && (
                            filteredForms.length ? (
                                <ul>
                                    {filteredForms.map((form) => (
                                        <li key={form.id}>
                                            <div>
                                                <strong>{form.name}</strong>
                                                <span>
                                                    v{form.version ?? '1'} · Updated{' '}
                                                    {form.updatedAt ? new Date(form.updatedAt).toLocaleString() : 'recently'}
                                                </span>
                                                {form.description && <p>{form.description}</p>}
                                            </div>
                                            <button type="button" onClick={() => handleLaunchPreview(form.id)} disabled={!readyForDataEntry}>
                                                Start data entry
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="landing-status">No forms are configured for the selected program and organisation unit.</p>
                            )
                        )}
                        {!selectionReady && !formsLoading && !formsError && assignedForms.length > 0 && (
                            <p className="landing-status">Pick a program and organisation unit to preview forms.</p>
                        )}
                    </div>
                </section>
            )}

            <AppFooter />
        </div>
    );
};

interface OrgUnitTreeProps {
    nodes: OrgTreeNode[];
    expanded: Set<string>;
    selectedId?: string;
    onToggle: (nodeId: string) => void;
    onSelect: (node: OrgTreeNode) => void;
}

const OrgUnitTree = ({ nodes, expanded, selectedId, onToggle, onSelect }: OrgUnitTreeProps): ReactElement => {
    if (!nodes.length) {
        return <p className="landing-status">No organisation units available.</p>;
    }

    const renderNode = (node: OrgTreeNode, depth: number): ReactElement => {
        const hasChildren = node.children.length > 0;
        const isExpanded = expanded.has(node.id);
        return (
            <div key={node.id} className="landing-org-node" style={{ marginLeft: depth * 16 }}>
                {hasChildren ? (
                    <button
                        type="button"
                        className="landing-org-toggle"
                        onClick={() => onToggle(node.id)}
                        aria-label="Toggle children"
                    >
                        {isExpanded ? '−' : '+'}
                    </button>
                ) : (
                    <span className="landing-org-toggle landing-org-toggle--placeholder" />
                )}
                <button
                    type="button"
                    className={`landing-org-select ${selectedId === node.id ? 'is-selected' : ''}`}
                    onClick={() => onSelect(node)}
                >
                    <span>{node.displayName ?? node.id}</span>
                    <small>
                        L{node.level ?? '?'} · {node.id}
                    </small>
                </button>
                {hasChildren && isExpanded && node.children.map((child) => renderNode(child, depth + 1))}
            </div>
        );
    };

    return <div className="landing-org-tree">{nodes.map((node) => renderNode(node, 0))}</div>;
};
