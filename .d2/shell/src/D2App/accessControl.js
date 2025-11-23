const BUILDER_ACCESS = {
  label: 'Capture Form Builder',
  authorities: ['ALL', 'F_METADATA_MANAGE'],
  userGroups: ['Capture Form Builders']
};
const DATA_ENTRY_ACCESS = {
  label: 'Capture Form Data Entry',
  authorities: ['ALL', 'F_DATAVALUE_ADD'],
  userGroups: ['Capture Form Data Entry Team']
};
const normalize = value => value ? value.toLowerCase() : null;
const hasAuthority = (userAuthorities, required) => {
  if (!required.length) {
    return true;
  }
  const authoritySet = new Set(userAuthorities);
  return required.some(req => authoritySet.has(req));
};
const hasGroup = (userGroups, required) => {
  if (!required.length) {
    return true;
  }
  const normalizedRequired = new Set(required.map(value => value.toLowerCase()));
  return userGroups.some(group => {
    const idMatch = normalize(group.id);
    const nameMatch = normalize(group.name);
    return idMatch && normalizedRequired.has(idMatch) || nameMatch && normalizedRequired.has(nameMatch);
  });
};
const evaluate = (user, config) => {
  var _user$authorities, _user$userGroups;
  const authorities = (_user$authorities = user === null || user === void 0 ? void 0 : user.authorities) !== null && _user$authorities !== void 0 ? _user$authorities : [];
  const groups = (_user$userGroups = user === null || user === void 0 ? void 0 : user.userGroups) !== null && _user$userGroups !== void 0 ? _user$userGroups : [];
  const allowed = hasAuthority(authorities, config.authorities) || hasGroup(groups, config.userGroups);
  return allowed ? {
    allowed: true
  } : {
    allowed: false,
    reason: `Requires membership in ${config.label} role or group.`
  };
};
export const buildAccessSummary = user => ({
  builder: evaluate(user, BUILDER_ACCESS),
  dataEntry: evaluate(user, DATA_ENTRY_ACCESS)
});
export const accessConfigs = {
  builder: BUILDER_ACCESS,
  dataEntry: DATA_ENTRY_ACCESS
};