import React, { useEffect, useMemo, useState } from 'react';
import { useDataQuery } from '@dhis2/app-runtime';
import './LandingPage.css';
import { AppFooter } from './AppFooter';
import { APP_NAME } from '../appMeta';
import { createLocalStorageAdapter } from '../state/schema/schemaPersistence';
import { hasOrgUnitAssignments, orgScopeMatchesSelection } from '../state/schema/schemaGuards';
import { runMigrations } from '../state/schema/schemaMigrations';
const adapter = createLocalStorageAdapter();
const FORMS_COLLECTION_KEY = 'captureFormBuilder.forms';
const selectionQuery = {
  programs: {
    resource: 'programs',
    params: {
      paging: false,
      fields: 'id,displayName,programType'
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
const parentFromPath = path => {
  if (!path) {
    return null;
  }
  const parts = path.split('/').filter(Boolean);
  if (parts.length < 2) {
    return null;
  }
  return parts[parts.length - 2];
};
const buildOrgTree = records => {
  const map = new Map();
  records.forEach(record => {
    map.set(record.id, {
      ...record,
      children: []
    });
  });
  const roots = [];
  records.forEach(record => {
    var _record$parent$id, _record$parent;
    const node = map.get(record.id);
    if (!node) {
      return;
    }
    const parentId = (_record$parent$id = (_record$parent = record.parent) === null || _record$parent === void 0 ? void 0 : _record$parent.id) !== null && _record$parent$id !== void 0 ? _record$parent$id : parentFromPath(record.path);
    if (parentId && map.has(parentId)) {
      var _map$get;
      (_map$get = map.get(parentId)) === null || _map$get === void 0 ? void 0 : _map$get.children.push(node);
    } else {
      roots.push(node);
    }
  });
  const sortNodes = nodes => {
    nodes.sort((a, b) => {
      var _a$displayName, _b$displayName;
      return ((_a$displayName = a.displayName) !== null && _a$displayName !== void 0 ? _a$displayName : a.id).localeCompare((_b$displayName = b.displayName) !== null && _b$displayName !== void 0 ? _b$displayName : b.id);
    });
    nodes.forEach(node => sortNodes(node.children));
  };
  sortNodes(roots);
  return roots;
};
const buildOrgIndex = records => {
  const index = new Map();
  records.forEach(record => {
    if (record.id) {
      index.set(record.id, {
        id: record.id,
        level: record.level,
        path: record.path,
        name: record.displayName
      });
    }
  });
  return index;
};
const upgradeSchema = schema => {
  if (!schema) {
    return null;
  }
  const {
    schema: migrated
  } = runMigrations(schema);
  return migrated;
};
const summarizeForm = schema => ({
  id: schema.id,
  name: schema.name,
  description: schema.description,
  version: schema.version,
  updatedAt: schema.updatedAt,
  programRef: schema.programRef,
  orgUnitScope: schema.orgUnitScope
});
const parseCollection = () => {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }
  const raw = window.localStorage.getItem(FORMS_COLLECTION_KEY);
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.warn('Unable to parse cached forms collection', error);
    return [];
  }
};
export const LandingPage = ({
  user,
  access,
  onNavigate
}) => {
  var _typedSelection$progr, _typedSelection$progr2, _typedSelection$orgUn, _typedSelection$orgUn2, _programOptions$find$, _programOptions$find, _ref, _selectedOrgUnit$name;
  const [forms, setForms] = useState([]);
  const [formsLoading, setFormsLoading] = useState(true);
  const [formsError, setFormsError] = useState(null);
  const [showForms, setShowForms] = useState(false);
  const [selectedProgramId, setSelectedProgramId] = useState('');
  const [selectedOrgUnitId, setSelectedOrgUnitId] = useState('');
  const [expandedOrgNodes, setExpandedOrgNodes] = useState(new Set());
  const {
    loading: scopeLoading,
    error: scopeError,
    data: scopeData
  } = useDataQuery(selectionQuery);
  const typedSelection = scopeData;
  const programOptions = (_typedSelection$progr = typedSelection === null || typedSelection === void 0 ? void 0 : (_typedSelection$progr2 = typedSelection.programs) === null || _typedSelection$progr2 === void 0 ? void 0 : _typedSelection$progr2.programs) !== null && _typedSelection$progr !== void 0 ? _typedSelection$progr : [];
  const orgUnitRecords = (_typedSelection$orgUn = typedSelection === null || typedSelection === void 0 ? void 0 : (_typedSelection$orgUn2 = typedSelection.orgUnits) === null || _typedSelection$orgUn2 === void 0 ? void 0 : _typedSelection$orgUn2.organisationUnits) !== null && _typedSelection$orgUn !== void 0 ? _typedSelection$orgUn : [];
  const orgTree = useMemo(() => buildOrgTree(orgUnitRecords !== null && orgUnitRecords !== void 0 ? orgUnitRecords : []), [orgUnitRecords]);
  const orgIndex = useMemo(() => buildOrgIndex(orgUnitRecords !== null && orgUnitRecords !== void 0 ? orgUnitRecords : []), [orgUnitRecords]);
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
            const upgraded = cached.map(schema => upgradeSchema(schema)).filter(value => Boolean(value));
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
    setExpandedOrgNodes(prev => {
      if (prev.size) {
        return prev;
      }
      return new Set(orgTree.map(node => node.id));
    });
  }, [orgTree]);
  useEffect(() => {
    if (programOptions.length === 1 && !selectedProgramId) {
      setSelectedProgramId(programOptions[0].id);
    }
  }, [programOptions, selectedProgramId]);
  const greeting = useMemo(() => {
    var _user$displayName;
    const name = (_user$displayName = user === null || user === void 0 ? void 0 : user.displayName) !== null && _user$displayName !== void 0 ? _user$displayName : user === null || user === void 0 ? void 0 : user.id;
    return name ? `Hi ${name}, welcome back.` : `Welcome to ${APP_NAME}`;
  }, [user]);
  const toggleExpandedNode = nodeId => {
    setExpandedOrgNodes(prev => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  };
  const handleSelectOrgUnit = node => {
    setSelectedOrgUnitId(node.id);
  };
  const assignedForms = useMemo(() => forms.filter(form => {
    var _form$programRef;
    return ((_form$programRef = form.programRef) === null || _form$programRef === void 0 ? void 0 : _form$programRef.id) && hasOrgUnitAssignments(form.orgUnitScope);
  }), [forms]);
  const hiddenForms = Math.max(0, forms.length - assignedForms.length);
  const selectionReady = Boolean(selectedProgramId && selectedOrgUnit);
  const filteredForms = useMemo(() => {
    if (!selectionReady || !selectedOrgUnit) {
      return [];
    }
    return assignedForms.filter(form => {
      var _form$programRef2;
      return ((_form$programRef2 = form.programRef) === null || _form$programRef2 === void 0 ? void 0 : _form$programRef2.id) === selectedProgramId && orgScopeMatchesSelection(form.orgUnitScope, selectedOrgUnit);
    });
  }, [assignedForms, selectedOrgUnit, selectedProgramId, selectionReady]);
  const selectedProgramLabel = selectedProgramId ? (_programOptions$find$ = (_programOptions$find = programOptions.find(program => program.id === selectedProgramId)) === null || _programOptions$find === void 0 ? void 0 : _programOptions$find.displayName) !== null && _programOptions$find$ !== void 0 ? _programOptions$find$ : selectedProgramId : null;
  const selectedOrgLabel = (_ref = (_selectedOrgUnit$name = selectedOrgUnit === null || selectedOrgUnit === void 0 ? void 0 : selectedOrgUnit.name) !== null && _selectedOrgUnit$name !== void 0 ? _selectedOrgUnit$name : selectedOrgUnit === null || selectedOrgUnit === void 0 ? void 0 : selectedOrgUnit.id) !== null && _ref !== void 0 ? _ref : null;
  const readyForDataEntry = Boolean(selectionReady);
  const handleShowForms = () => {
    if (!access.dataEntry.allowed) {
      return;
    }
    setShowForms(prev => !prev);
  };
  const handleLaunchPreview = formId => {
    if (!readyForDataEntry) {
      return;
    }
    onNavigate('preview', {
      formId,
      programId: selectedProgramId,
      programName: selectedProgramLabel !== null && selectedProgramLabel !== void 0 ? selectedProgramLabel : undefined,
      orgUnitId: selectedOrgUnitId,
      orgUnitPath: selectedOrgUnit === null || selectedOrgUnit === void 0 ? void 0 : selectedOrgUnit.path,
      orgUnitLevel: selectedOrgUnit !== null && selectedOrgUnit !== void 0 && selectedOrgUnit.level ? String(selectedOrgUnit.level) : undefined,
      orgUnitName: selectedOrgUnit === null || selectedOrgUnit === void 0 ? void 0 : selectedOrgUnit.name
    });
  };
  return /*#__PURE__*/React.createElement("div", {
    className: "landing-page"
  }, /*#__PURE__*/React.createElement("section", {
    className: "landing-hero"
  }, /*#__PURE__*/React.createElement("span", {
    className: "landing-badge"
  }, "Capture ready"), /*#__PURE__*/React.createElement("h1", null, APP_NAME), /*#__PURE__*/React.createElement("p", null, greeting, " Use the builder to craft DHIS2-ready capture forms or jump directly into data entry.")), /*#__PURE__*/React.createElement("section", {
    className: "landing-actions"
  }, /*#__PURE__*/React.createElement("article", {
    className: `landing-card ${access.dataEntry.allowed ? '' : 'is-disabled'}`
  }, /*#__PURE__*/React.createElement("h2", null, "Enter data"), /*#__PURE__*/React.createElement("p", null, "Browse created forms and capture events using the preview runtime."), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: handleShowForms,
    disabled: !access.dataEntry.allowed
  }, showForms ? 'Hide created forms' : 'Show created forms'), !access.dataEntry.allowed && /*#__PURE__*/React.createElement("p", {
    className: "landing-restriction"
  }, access.dataEntry.reason)), /*#__PURE__*/React.createElement("article", {
    className: `landing-card ${access.builder.allowed ? '' : 'is-disabled'}`
  }, /*#__PURE__*/React.createElement("h2", null, "Design forms"), /*#__PURE__*/React.createElement("p", null, "Create, organize, and publish capture schemas with drag-and-drop controls."), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onNavigate('builder'),
    disabled: !access.builder.allowed
  }, "Open Form Builder"), !access.builder.allowed && /*#__PURE__*/React.createElement("p", {
    className: "landing-restriction"
  }, access.builder.reason))), showForms && /*#__PURE__*/React.createElement("section", {
    className: "landing-form-list"
  }, /*#__PURE__*/React.createElement("header", null, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h3", null, "Data-entry scope"), /*#__PURE__*/React.createElement("p", null, "Select a DHIS2 program and organisation unit to see matching forms.")), /*#__PURE__*/React.createElement("span", null, selectionReady ? `${filteredForms.length} matching form${filteredForms.length === 1 ? '' : 's'}` : `${assignedForms.length} assignable form${assignedForms.length === 1 ? '' : 's'}`)), /*#__PURE__*/React.createElement("div", {
    className: "landing-form-list__scope"
  }, /*#__PURE__*/React.createElement("article", null, /*#__PURE__*/React.createElement("label", {
    htmlFor: "landing-program"
  }, "Program *"), scopeLoading ? /*#__PURE__*/React.createElement("p", {
    className: "landing-status"
  }, "Loading programs\u2026") : scopeError ? /*#__PURE__*/React.createElement("p", {
    className: "landing-status is-error"
  }, "Unable to load programs.") : programOptions.length ? /*#__PURE__*/React.createElement("select", {
    id: "landing-program",
    value: selectedProgramId,
    onChange: event => setSelectedProgramId(event.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "Select a program\u2026"), programOptions.map(program => {
    var _program$displayName;
    return /*#__PURE__*/React.createElement("option", {
      key: program.id,
      value: program.id
    }, (_program$displayName = program.displayName) !== null && _program$displayName !== void 0 ? _program$displayName : program.id);
  })) : /*#__PURE__*/React.createElement("p", {
    className: "landing-status"
  }, "No programs available."), selectedProgramLabel && /*#__PURE__*/React.createElement("p", {
    className: "landing-hint"
  }, "Selected: ", selectedProgramLabel)), /*#__PURE__*/React.createElement("article", null, /*#__PURE__*/React.createElement("div", {
    className: "landing-org-header"
  }, /*#__PURE__*/React.createElement("label", null, "Organisation units *"), selectedOrgLabel && /*#__PURE__*/React.createElement("span", null, selectedOrgLabel)), scopeLoading ? /*#__PURE__*/React.createElement("p", {
    className: "landing-status"
  }, "Loading organisation units\u2026") : scopeError ? /*#__PURE__*/React.createElement("p", {
    className: "landing-status is-error"
  }, "Unable to load organisation units.") : /*#__PURE__*/React.createElement(OrgUnitTree, {
    nodes: orgTree,
    expanded: expandedOrgNodes,
    selectedId: selectedOrgUnitId,
    onToggle: toggleExpandedNode,
    onSelect: handleSelectOrgUnit
  }))), hiddenForms > 0 && /*#__PURE__*/React.createElement("p", {
    className: "landing-status landing-status--muted"
  }, hiddenForms, " form", hiddenForms === 1 ? '' : 's', " hidden \u2014 assign a program and org scope in the builder to enable data entry."), /*#__PURE__*/React.createElement("div", {
    className: "landing-form-results"
  }, formsLoading && /*#__PURE__*/React.createElement("p", {
    className: "landing-status"
  }, "Loading forms\u2026"), formsError && /*#__PURE__*/React.createElement("p", {
    className: "landing-status is-error"
  }, formsError), !formsLoading && !formsError && !forms.length && /*#__PURE__*/React.createElement("p", {
    className: "landing-status"
  }, "No forms found yet. Create one in the builder to see it here."), !formsLoading && !formsError && forms.length > 0 && !assignedForms.length && /*#__PURE__*/React.createElement("p", {
    className: "landing-status"
  }, "Existing forms must be updated with Program and Organisation scope metadata before they appear here."), selectionReady && !formsLoading && !formsError && assignedForms.length > 0 && (filteredForms.length ? /*#__PURE__*/React.createElement("ul", null, filteredForms.map(form => {
    var _form$version;
    return /*#__PURE__*/React.createElement("li", {
      key: form.id
    }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("strong", null, form.name), /*#__PURE__*/React.createElement("span", null, "v", (_form$version = form.version) !== null && _form$version !== void 0 ? _form$version : '1', " \xB7 Updated", ' ', form.updatedAt ? new Date(form.updatedAt).toLocaleString() : 'recently'), form.description && /*#__PURE__*/React.createElement("p", null, form.description)), /*#__PURE__*/React.createElement("button", {
      type: "button",
      onClick: () => handleLaunchPreview(form.id),
      disabled: !readyForDataEntry
    }, "Start data entry"));
  })) : /*#__PURE__*/React.createElement("p", {
    className: "landing-status"
  }, "No forms are configured for the selected program and organisation unit.")), !selectionReady && !formsLoading && !formsError && assignedForms.length > 0 && /*#__PURE__*/React.createElement("p", {
    className: "landing-status"
  }, "Pick a program and organisation unit to preview forms."))), /*#__PURE__*/React.createElement(AppFooter, null));
};
const OrgUnitTree = ({
  nodes,
  expanded,
  selectedId,
  onToggle,
  onSelect
}) => {
  if (!nodes.length) {
    return /*#__PURE__*/React.createElement("p", {
      className: "landing-status"
    }, "No organisation units available.");
  }
  const renderNode = (node, depth) => {
    var _node$displayName, _node$level;
    const hasChildren = node.children.length > 0;
    const isExpanded = expanded.has(node.id);
    return /*#__PURE__*/React.createElement("div", {
      key: node.id,
      className: "landing-org-node",
      style: {
        marginLeft: depth * 16
      }
    }, hasChildren ? /*#__PURE__*/React.createElement("button", {
      type: "button",
      className: "landing-org-toggle",
      onClick: () => onToggle(node.id),
      "aria-label": "Toggle children"
    }, isExpanded ? '−' : '+') : /*#__PURE__*/React.createElement("span", {
      className: "landing-org-toggle landing-org-toggle--placeholder"
    }), /*#__PURE__*/React.createElement("button", {
      type: "button",
      className: `landing-org-select ${selectedId === node.id ? 'is-selected' : ''}`,
      onClick: () => onSelect(node)
    }, /*#__PURE__*/React.createElement("span", null, (_node$displayName = node.displayName) !== null && _node$displayName !== void 0 ? _node$displayName : node.id), /*#__PURE__*/React.createElement("small", null, "L", (_node$level = node.level) !== null && _node$level !== void 0 ? _node$level : '?', " \xB7 ", node.id)), hasChildren && isExpanded && node.children.map(child => renderNode(child, depth + 1)));
  };
  return /*#__PURE__*/React.createElement("div", {
    className: "landing-org-tree"
  }, nodes.map(node => renderNode(node, 0)));
};