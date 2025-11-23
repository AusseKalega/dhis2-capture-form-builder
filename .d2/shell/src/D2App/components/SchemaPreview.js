function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
import React, { Fragment, useEffect, useMemo, useState } from 'react';
import { useDataEngine } from '@dhis2/app-runtime';
import { createLocalStorageAdapter } from '../state/schema/schemaPersistence';
import './SchemaPreview.css';
import { AppFooter } from './AppFooter';
import { runMigrations } from '../state/schema/schemaMigrations';
import { orgScopeMatchesSelection } from '../state/schema/schemaGuards';
const adapter = createLocalStorageAdapter();
const FORMS_COLLECTION_KEY = 'captureFormBuilder.forms';
const createOccurrenceId = () => `occ-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const parseFormsCollection = () => {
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
    console.warn('Unable to parse stored forms collection', error);
    return [];
  }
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
const loadSchemaById = async formId => {
  if (formId) {
    const collection = parseFormsCollection();
    const match = collection.find(entry => entry.id === formId);
    if (match) {
      return upgradeSchema(match);
    }
  }
  const persisted = await adapter.load();
  return upgradeSchema(persisted);
};
export const SchemaPreview = () => {
  var _searchParams$get, _searchParams$get2, _searchParams$get3, _searchParams$get4, _searchParams$get5, _ref, _ref2, _schema$programRef2, _ref3, _orgSelection$name;
  const [schema, setSchema] = useState(null);
  const [values, setValues] = useState({});
  const [repeatInstances, setRepeatInstances] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitMessage, setSubmitMessage] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const engine = useDataEngine();
  const searchParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const requestedFormId = searchParams.get('formId');
  const selectedProgramId = (_searchParams$get = searchParams.get('programId')) !== null && _searchParams$get !== void 0 ? _searchParams$get : undefined;
  const selectedProgramName = (_searchParams$get2 = searchParams.get('programName')) !== null && _searchParams$get2 !== void 0 ? _searchParams$get2 : undefined;
  const selectedOrgUnitId = (_searchParams$get3 = searchParams.get('orgUnitId')) !== null && _searchParams$get3 !== void 0 ? _searchParams$get3 : undefined;
  const selectedOrgUnitName = (_searchParams$get4 = searchParams.get('orgUnitName')) !== null && _searchParams$get4 !== void 0 ? _searchParams$get4 : undefined;
  const selectedOrgUnitPath = (_searchParams$get5 = searchParams.get('orgUnitPath')) !== null && _searchParams$get5 !== void 0 ? _searchParams$get5 : undefined;
  const selectedOrgUnitLevelParam = searchParams.get('orgUnitLevel');
  const selectionFromParams = useMemo(() => {
    if (!selectedOrgUnitId) {
      return undefined;
    }
    const parsedLevel = selectedOrgUnitLevelParam ? Number(selectedOrgUnitLevelParam) : undefined;
    return {
      id: selectedOrgUnitId,
      name: selectedOrgUnitName !== null && selectedOrgUnitName !== void 0 ? selectedOrgUnitName : undefined,
      path: selectedOrgUnitPath !== null && selectedOrgUnitPath !== void 0 ? selectedOrgUnitPath : undefined,
      level: Number.isFinite(parsedLevel) ? parsedLevel : undefined
    };
  }, [selectedOrgUnitId, selectedOrgUnitLevelParam, selectedOrgUnitName, selectedOrgUnitPath]);
  const [orgSelection, setOrgSelection] = useState(selectionFromParams);
  const [selectionNote, setSelectionNote] = useState(null);
  const [selectionResolving, setSelectionResolving] = useState(false);
  const buildValueKey = (nodeId, scopePrefix) => scopePrefix ? `${scopePrefix}:${nodeId}` : nodeId;
  const buildRepeatScope = (scopePrefix, repeatId, occurrenceId) => scopePrefix ? `${scopePrefix}:${repeatId}:${occurrenceId}` : `${repeatId}:${occurrenceId}`;
  useEffect(() => {
    let isMounted = true;
    loadSchemaById(requestedFormId).then(persisted => {
      if (!isMounted) {
        return;
      }
      setSchema(persisted);
      if (persisted) {
        const seededValues = {};
        Object.values(persisted.nodes).forEach(node => {
          if (node.type === 'field' && node.defaultValue !== undefined) {
            seededValues[node.id] = node.defaultValue;
          }
        });
        setValues(seededValues);
        const repeats = {};
        Object.values(persisted.nodes).forEach(node => {
          if (node.type === 'repeat') {
            var _node$minOccurrences;
            const minCount = Math.max(1, (_node$minOccurrences = node.minOccurrences) !== null && _node$minOccurrences !== void 0 ? _node$minOccurrences : 1);
            repeats[node.id] = Array.from({
              length: minCount
            }, () => createOccurrenceId());
          }
        });
        setRepeatInstances(repeats);
        return;
      }
      setValues({});
      setRepeatInstances({});
    }).finally(() => {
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
    setRepeatInstances(prev => {
      let changed = false;
      const next = {
        ...prev
      };
      Object.values(schema.nodes).forEach(node => {
        if (node.type !== 'repeat') {
          return;
        }
        if (!next[node.id] || next[node.id].length === 0) {
          var _node$minOccurrences2;
          const minCount = Math.max(1, (_node$minOccurrences2 = node.minOccurrences) !== null && _node$minOccurrences2 !== void 0 ? _node$minOccurrences2 : 1);
          next[node.id] = Array.from({
            length: minCount
          }, () => createOccurrenceId());
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [schema]);
  const handleValueChange = (valueKey, value) => {
    setValues(prev => ({
      ...prev,
      [valueKey]: value
    }));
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
    if (selectionFromParams !== null && selectionFromParams !== void 0 && selectionFromParams.path && (selectionFromParams === null || selectionFromParams === void 0 ? void 0 : selectionFromParams.level) !== undefined) {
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
            params: {
              fields: 'id,displayName,path,level'
            }
          }
        });
        if (cancelled) {
          return;
        }
        const orgUnit = response.orgUnit;
        if (!orgUnit) {
          throw new Error('No organisation unit returned');
        }
        setOrgSelection({
          id: orgUnit.id,
          name: orgUnit.displayName,
          path: orgUnit.path,
          level: orgUnit.level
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
    var _schema$programRef;
    if (!schema || !selectedProgramId || !orgSelection) {
      return false;
    }
    if (((_schema$programRef = schema.programRef) === null || _schema$programRef === void 0 ? void 0 : _schema$programRef.id) !== selectedProgramId) {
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
      return selectionResolving ? 'Validating organisation unit selection…' : selectionNote !== null && selectionNote !== void 0 ? selectionNote : 'Organisation unit details unavailable.';
    }
    if (!scopeAligned) {
      return 'This form is not configured for the selected Program / Organisation unit.';
    }
    return null;
  }, [selectionMissing, schema, orgSelection, selectionResolving, selectionNote, scopeAligned]);
  const readyForDataEntry = Boolean(schema && !guardMessage);
  const programLabel = (_ref = (_ref2 = selectedProgramName !== null && selectedProgramName !== void 0 ? selectedProgramName : schema === null || schema === void 0 ? void 0 : (_schema$programRef2 = schema.programRef) === null || _schema$programRef2 === void 0 ? void 0 : _schema$programRef2.name) !== null && _ref2 !== void 0 ? _ref2 : selectedProgramId) !== null && _ref !== void 0 ? _ref : 'Not provided';
  const orgLabel = (_ref3 = (_orgSelection$name = orgSelection === null || orgSelection === void 0 ? void 0 : orgSelection.name) !== null && _orgSelection$name !== void 0 ? _orgSelection$name : orgSelection === null || orgSelection === void 0 ? void 0 : orgSelection.id) !== null && _ref3 !== void 0 ? _ref3 : 'Not provided';
  const createSubmissionKey = () => `submission-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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
      organisationUnitId: selectedOrgUnitId
    };
    const submissionKey = createSubmissionKey();
    setIsSubmitting(true);
    try {
      await engine.mutate({
        type: 'create',
        resource: `dataStore/capture-form-builder-submissions/${submissionKey}`,
        data: payload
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
  const addRepeatOccurrence = node => {
    setRepeatInstances(prev => {
      var _prev$node$id;
      const current = (_prev$node$id = prev[node.id]) !== null && _prev$node$id !== void 0 ? _prev$node$id : [];
      if (node.maxOccurrences && current.length >= node.maxOccurrences) {
        return prev;
      }
      return {
        ...prev,
        [node.id]: [...current, createOccurrenceId()]
      };
    });
  };
  const removeRepeatOccurrence = (node, occurrenceId) => {
    var _node$minOccurrences3;
    const minRequired = Math.max(1, (_node$minOccurrences3 = node.minOccurrences) !== null && _node$minOccurrences3 !== void 0 ? _node$minOccurrences3 : 1);
    let removed = false;
    setRepeatInstances(prev => {
      var _prev$node$id2;
      const current = (_prev$node$id2 = prev[node.id]) !== null && _prev$node$id2 !== void 0 ? _prev$node$id2 : [];
      if (current.length <= minRequired) {
        return prev;
      }
      const nextList = current.filter(id => id !== occurrenceId);
      if (nextList.length === current.length) {
        return prev;
      }
      removed = true;
      return {
        ...prev,
        [node.id]: nextList
      };
    });
    if (removed) {
      const prefix = `${node.id}:${occurrenceId}`;
      setValues(prev => {
        const next = {
          ...prev
        };
        Object.keys(next).forEach(key => {
          if (key === prefix || key.startsWith(`${prefix}:`)) {
            delete next[key];
          }
        });
        return next;
      });
    }
  };
  const renderFieldInput = (node, valueKey) => {
    var _ref4, _node$options, _node$options2;
    const commonProps = {
      id: valueKey,
      name: valueKey,
      value: (_ref4 = values[valueKey]) !== null && _ref4 !== void 0 ? _ref4 : '',
      onChange: event => handleValueChange(valueKey, event.target.value)
    };
    switch (node.fieldKind) {
      case 'number':
        return /*#__PURE__*/React.createElement("input", _extends({
          type: "number"
        }, commonProps));
      case 'date':
        return /*#__PURE__*/React.createElement("input", _extends({
          type: "date"
        }, commonProps));
      case 'textarea':
        return /*#__PURE__*/React.createElement("textarea", commonProps);
      case 'select':
        return /*#__PURE__*/React.createElement("select", commonProps, /*#__PURE__*/React.createElement("option", {
          value: ""
        }, "Select\u2026"), ((_node$options = node.options) !== null && _node$options !== void 0 ? _node$options : []).map(option => /*#__PURE__*/React.createElement("option", {
          key: option.value,
          value: option.value
        }, option.label)));
      case 'multiSelect':
        return /*#__PURE__*/React.createElement("div", {
          className: "preview-multiselect"
        }, ((_node$options2 = node.options) !== null && _node$options2 !== void 0 ? _node$options2 : []).map(option => {
          const selectedValues = Array.isArray(values[valueKey]) ? values[valueKey] : [];
          const selected = selectedValues.includes(option.value);
          return /*#__PURE__*/React.createElement("label", {
            key: option.value
          }, /*#__PURE__*/React.createElement("input", {
            type: "checkbox",
            checked: selected,
            onChange: event => {
              const current = [...selectedValues];
              if (event.target.checked) {
                current.push(option.value);
              } else {
                handleValueChange(valueKey, current.filter(val => val !== option.value));
                return;
              }
              handleValueChange(valueKey, current);
            }
          }), option.label);
        }));
      case 'boolean':
        return /*#__PURE__*/React.createElement("select", commonProps, /*#__PURE__*/React.createElement("option", {
          value: ""
        }, "Select\u2026"), /*#__PURE__*/React.createElement("option", {
          value: "true"
        }, "Yes"), /*#__PURE__*/React.createElement("option", {
          value: "false"
        }, "No"));
      case 'file':
        return /*#__PURE__*/React.createElement("input", {
          type: "file",
          onChange: event => {
            var _event$target$files$, _event$target$files, _event$target$files$2;
            return handleValueChange(valueKey, (_event$target$files$ = (_event$target$files = event.target.files) === null || _event$target$files === void 0 ? void 0 : (_event$target$files$2 = _event$target$files[0]) === null || _event$target$files$2 === void 0 ? void 0 : _event$target$files$2.name) !== null && _event$target$files$ !== void 0 ? _event$target$files$ : '');
          }
        });
      case 'geolocation':
        return /*#__PURE__*/React.createElement("input", _extends({
          type: "text",
          placeholder: "Lat,Lng or GeoJSON"
        }, commonProps, {
          onChange: event => handleValueChange(valueKey, event.target.value)
        }));
      default:
        return /*#__PURE__*/React.createElement("input", _extends({
          type: "text"
        }, commonProps));
    }
  };
  const renderMatrix = (node, valueKeyBase) => /*#__PURE__*/React.createElement("table", {
    className: "preview-matrix"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("th", null), node.columns.map(column => /*#__PURE__*/React.createElement("th", {
    key: column.id
  }, column.label)))), /*#__PURE__*/React.createElement("tbody", null, node.rows.map(row => /*#__PURE__*/React.createElement("tr", {
    key: row.id
  }, /*#__PURE__*/React.createElement("th", null, row.label), node.columns.map(column => {
    var _ref5;
    const cellId = `${valueKeyBase}:${row.id}:${column.id}`;
    const mappingKey = `${row.id}:${column.id}`;
    const mapping = node.cellMappings[mappingKey];
    const bindingLabel = mapping !== null && mapping !== void 0 && mapping.elementId ? `Data element ${mapping.elementId}` : mapping !== null && mapping !== void 0 && mapping.attributeId ? `Attribute ${mapping.attributeId}` : null;
    return /*#__PURE__*/React.createElement("td", {
      key: cellId
    }, /*#__PURE__*/React.createElement("input", {
      type: "text",
      value: (_ref5 = values[cellId]) !== null && _ref5 !== void 0 ? _ref5 : '',
      onChange: event => handleValueChange(cellId, event.target.value),
      "data-dhis2-element": mapping === null || mapping === void 0 ? void 0 : mapping.elementId,
      "data-dhis2-attribute": mapping === null || mapping === void 0 ? void 0 : mapping.attributeId
    }), bindingLabel ? /*#__PURE__*/React.createElement("small", {
      className: "preview-binding"
    }, bindingLabel) : /*#__PURE__*/React.createElement("small", {
      className: "preview-binding preview-binding--warning"
    }, "No DHIS2 mapping"));
  })))));
  const renderNode = (nodeId, scopePrefix) => {
    if (!schema) {
      return null;
    }
    const node = schema.nodes[nodeId];
    if (!node) {
      return null;
    }
    const elementKey = scopePrefix ? `${scopePrefix}:${node.id}` : node.id;
    switch (node.type) {
      case 'field':
        {
          var _node$columnSpan;
          const valueKey = buildValueKey(node.id, scopePrefix);
          const columnSpan = Math.min(Math.max((_node$columnSpan = node.columnSpan) !== null && _node$columnSpan !== void 0 ? _node$columnSpan : 12, 1), 12);
          return /*#__PURE__*/React.createElement("div", {
            key: elementKey,
            className: "preview-field",
            style: {
              gridColumn: `span ${columnSpan}`
            }
          }, /*#__PURE__*/React.createElement("label", {
            htmlFor: valueKey
          }, node.label), renderFieldInput(node, valueKey));
        }
      case 'container':
        return /*#__PURE__*/React.createElement("section", {
          key: elementKey,
          className: "preview-section",
          style: {
            gridColumn: 'span 12'
          }
        }, /*#__PURE__*/React.createElement("header", null, /*#__PURE__*/React.createElement("h3", null, node.label), /*#__PURE__*/React.createElement("span", null, node.containerKind === 'panel' ? 'Section' : node.containerKind)), /*#__PURE__*/React.createElement("div", {
          className: "preview-grid"
        }, node.children.map(childId => renderNode(childId, scopePrefix))));
      case 'repeat':
        {
          var _node$minOccurrences4, _node$minOccurrences5, _node$maxOccurrences;
          const occurrences = repeatInstances[node.id] && repeatInstances[node.id].length ? repeatInstances[node.id] : Array.from({
            length: Math.max(1, (_node$minOccurrences4 = node.minOccurrences) !== null && _node$minOccurrences4 !== void 0 ? _node$minOccurrences4 : 1)
          }, () => createOccurrenceId());
          const currentCount = occurrences.length;
          const minCount = Math.max(1, (_node$minOccurrences5 = node.minOccurrences) !== null && _node$minOccurrences5 !== void 0 ? _node$minOccurrences5 : 1);
          const maxCount = (_node$maxOccurrences = node.maxOccurrences) !== null && _node$maxOccurrences !== void 0 ? _node$maxOccurrences : undefined;
          const disableAdd = maxCount ? currentCount >= maxCount : false;
          return /*#__PURE__*/React.createElement("section", {
            key: elementKey,
            className: "preview-repeat",
            style: {
              gridColumn: 'span 12'
            }
          }, /*#__PURE__*/React.createElement("header", null, /*#__PURE__*/React.createElement("h3", null, node.label), /*#__PURE__*/React.createElement("span", null, "Repeatable group")), /*#__PURE__*/React.createElement("p", {
            className: "preview-hint"
          }, "Add or remove occurrences to mimic how DHIS2 renders repeatable sections at runtime."), /*#__PURE__*/React.createElement("div", {
            className: "preview-repeat-controls"
          }, /*#__PURE__*/React.createElement("button", {
            type: "button",
            className: "ghost",
            onClick: () => addRepeatOccurrence(node),
            disabled: disableAdd
          }, "+ Add occurrence"), /*#__PURE__*/React.createElement("span", null, currentCount, " occurrence", currentCount === 1 ? '' : 's', maxCount ? ` / max ${maxCount}` : '')), /*#__PURE__*/React.createElement("div", {
            className: "repeat-occurrence-list"
          }, occurrences.map((occurrenceId, index) => {
            const occurrenceScope = buildRepeatScope(scopePrefix, node.id, occurrenceId);
            const canRemove = currentCount > minCount;
            return /*#__PURE__*/React.createElement("div", {
              key: occurrenceId,
              className: "repeat-occurrence"
            }, /*#__PURE__*/React.createElement("div", {
              className: "repeat-occurrence__header"
            }, /*#__PURE__*/React.createElement("strong", null, "Occurrence ", index + 1), /*#__PURE__*/React.createElement("button", {
              type: "button",
              className: "ghost",
              onClick: () => removeRepeatOccurrence(node, occurrenceId),
              disabled: !canRemove
            }, "Remove")), /*#__PURE__*/React.createElement("div", {
              className: "repeat-occurrence__body preview-grid"
            }, node.childIds.map(childId => renderNode(childId, occurrenceScope))));
          })));
        }
      case 'matrix':
        return /*#__PURE__*/React.createElement("section", {
          key: elementKey,
          className: "preview-section",
          style: {
            gridColumn: 'span 12'
          }
        }, /*#__PURE__*/React.createElement("header", null, /*#__PURE__*/React.createElement("h3", null, node.label), /*#__PURE__*/React.createElement("span", null, "Matrix")), renderMatrix(node, buildValueKey(node.id, scopePrefix)));
      default:
        return null;
    }
  };
  if (loading) {
    return /*#__PURE__*/React.createElement("div", {
      className: "preview-page"
    }, /*#__PURE__*/React.createElement("main", {
      className: "preview-shell"
    }, /*#__PURE__*/React.createElement("div", {
      className: "preview-header"
    }, "Loading schema\u2026")), /*#__PURE__*/React.createElement(AppFooter, null));
  }
  if (!schema) {
    return /*#__PURE__*/React.createElement("div", {
      className: "preview-page"
    }, /*#__PURE__*/React.createElement("main", {
      className: "preview-shell"
    }, /*#__PURE__*/React.createElement("div", {
      className: "preview-header"
    }, /*#__PURE__*/React.createElement("h1", null, "No saved schema available"), /*#__PURE__*/React.createElement("p", null, "Create or load a schema in the builder, then click \u201CSave & Launch in DHIS2\u201D."), /*#__PURE__*/React.createElement("a", {
      className: "preview-link",
      href: backToBuilderUrl
    }, "\u2190 Back to builder"))), /*#__PURE__*/React.createElement(AppFooter, null));
  }
  return /*#__PURE__*/React.createElement("div", {
    className: "preview-page"
  }, /*#__PURE__*/React.createElement("main", {
    className: "preview-shell"
  }, /*#__PURE__*/React.createElement("header", {
    className: "preview-header"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h1", null, schema.name), /*#__PURE__*/React.createElement("p", null, "Schema ID ", schema.id, " \xB7 Version ", schema.version)), /*#__PURE__*/React.createElement("div", {
    className: "preview-header__actions"
  }, /*#__PURE__*/React.createElement("a", {
    className: "preview-link",
    href: backToBuilderUrl
  }, "\u2190 Back to builder"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: "ghost",
    onClick: () => adapter.clear().then(() => window.location.reload())
  }, "Clear saved schema"))), /*#__PURE__*/React.createElement("section", {
    className: "preview-context"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("span", null, "Program"), /*#__PURE__*/React.createElement("strong", null, programLabel)), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("span", null, "Organisation unit"), /*#__PURE__*/React.createElement("strong", null, orgLabel))), /*#__PURE__*/React.createElement("section", {
    className: "preview-body"
  }, guardMessage && /*#__PURE__*/React.createElement("p", {
    className: "preview-guard"
  }, guardMessage), readyForDataEntry && schema.rootNodeIds.length ? /*#__PURE__*/React.createElement("div", {
    className: "preview-grid"
  }, schema.rootNodeIds.map(nodeId => /*#__PURE__*/React.createElement(Fragment, {
    key: nodeId
  }, renderNode(nodeId)))) : null, readyForDataEntry && !schema.rootNodeIds.length && /*#__PURE__*/React.createElement("p", null, "No nodes in this schema.")), /*#__PURE__*/React.createElement("footer", {
    className: "preview-footer"
  }, submitMessage && /*#__PURE__*/React.createElement("span", {
    className: "preview-message"
  }, submitMessage), /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: "primary",
    onClick: handleSubmit,
    disabled: isSubmitting || !readyForDataEntry
  }, isSubmitting ? 'Saving…' : 'Save to DHIS2'))), /*#__PURE__*/React.createElement(AppFooter, null));
};