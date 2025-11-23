import { FormSchema, OrgUnitScope } from './schemaTypes';

export interface OrgSelection {
    id: string;
    path?: string;
    level?: number;
    name?: string;
}

export const hasOrgUnitAssignments = (scope?: OrgUnitScope | null): boolean =>
    Boolean(scope && ((scope.levelIds?.length ?? 0) > 0 || (scope.orgUnits?.length ?? 0) > 0));

export const schemaHasRequiredAssignments = (schema?: FormSchema | null): boolean =>
    Boolean(schema?.programRef?.id && hasOrgUnitAssignments(schema?.orgUnitScope));

export const orgScopeMatchesSelection = (
    scope: OrgUnitScope | null | undefined,
    selection?: OrgSelection
): boolean => {
    if (!scope || !selection) {
        return false;
    }

    const hasLevelRule = (scope.levelIds?.length ?? 0) > 0;
    const hasNodeRule = (scope.orgUnits?.length ?? 0) > 0;
    const matchesLevel = hasLevelRule && selection.level !== undefined ? scope.levelIds!.includes(selection.level) : false;

    const matchesNode = hasNodeRule
        ? (scope.orgUnits ?? []).some((unit) => {
              if (!unit?.id) {
                  return false;
              }
              if (unit.id === selection.id) {
                  return true;
              }
              if (unit.path && selection.path) {
                  return selection.path.startsWith(unit.path);
              }
              return false;
          })
        : false;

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
