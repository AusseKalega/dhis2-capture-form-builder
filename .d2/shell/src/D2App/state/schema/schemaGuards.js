export const hasOrgUnitAssignments = scope => {
  var _scope$levelIds$lengt, _scope$levelIds, _scope$orgUnits$lengt, _scope$orgUnits;
  return Boolean(scope && (((_scope$levelIds$lengt = (_scope$levelIds = scope.levelIds) === null || _scope$levelIds === void 0 ? void 0 : _scope$levelIds.length) !== null && _scope$levelIds$lengt !== void 0 ? _scope$levelIds$lengt : 0) > 0 || ((_scope$orgUnits$lengt = (_scope$orgUnits = scope.orgUnits) === null || _scope$orgUnits === void 0 ? void 0 : _scope$orgUnits.length) !== null && _scope$orgUnits$lengt !== void 0 ? _scope$orgUnits$lengt : 0) > 0));
};
export const schemaHasRequiredAssignments = schema => {
  var _schema$programRef;
  return Boolean((schema === null || schema === void 0 ? void 0 : (_schema$programRef = schema.programRef) === null || _schema$programRef === void 0 ? void 0 : _schema$programRef.id) && hasOrgUnitAssignments(schema === null || schema === void 0 ? void 0 : schema.orgUnitScope));
};
export const orgScopeMatchesSelection = (scope, selection) => {
  var _scope$levelIds$lengt2, _scope$levelIds2, _scope$orgUnits$lengt2, _scope$orgUnits2, _scope$orgUnits3;
  if (!scope || !selection) {
    return false;
  }
  const hasLevelRule = ((_scope$levelIds$lengt2 = (_scope$levelIds2 = scope.levelIds) === null || _scope$levelIds2 === void 0 ? void 0 : _scope$levelIds2.length) !== null && _scope$levelIds$lengt2 !== void 0 ? _scope$levelIds$lengt2 : 0) > 0;
  const hasNodeRule = ((_scope$orgUnits$lengt2 = (_scope$orgUnits2 = scope.orgUnits) === null || _scope$orgUnits2 === void 0 ? void 0 : _scope$orgUnits2.length) !== null && _scope$orgUnits$lengt2 !== void 0 ? _scope$orgUnits$lengt2 : 0) > 0;
  const matchesLevel = hasLevelRule && selection.level !== undefined ? scope.levelIds.includes(selection.level) : false;
  const matchesNode = hasNodeRule ? ((_scope$orgUnits3 = scope.orgUnits) !== null && _scope$orgUnits3 !== void 0 ? _scope$orgUnits3 : []).some(unit => {
    if (!(unit !== null && unit !== void 0 && unit.id)) {
      return false;
    }
    if (unit.id === selection.id) {
      return true;
    }
    if (unit.path && selection.path) {
      return selection.path.startsWith(unit.path);
    }
    return false;
  }) : false;
  if (hasLevelRule && hasNodeRule) {
    return matchesLevel || matchesNode;
  }
  if (hasLevelRule) {
    return matchesLevel;
  }
  if (hasNodeRule) {
    return matchesNode;
  }
  return false;
};