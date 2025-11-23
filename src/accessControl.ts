export interface AccessCheck {
    allowed: boolean;
    reason?: string;
}
export interface UserGroupSummary {
    id?: string;
    name?: string;
}

export interface UserSummary {
    id?: string;
    displayName?: string;
    authorities?: string[];
    userGroups?: UserGroupSummary[];
}


export interface AccessSummary {
    builder: AccessCheck;
    dataEntry: AccessCheck;
}

export interface AccessConfig {
    label: string;
    authorities: string[];
    userGroups: string[];
}

const BUILDER_ACCESS: AccessConfig = {
    label: 'Capture Form Builder',
    authorities: ['ALL', 'F_METADATA_MANAGE'],
    userGroups: ['Capture Form Builders'],
};

const DATA_ENTRY_ACCESS: AccessConfig = {
    label: 'Capture Form Data Entry',
    authorities: ['ALL', 'F_DATAVALUE_ADD'],
    userGroups: ['Capture Form Data Entry Team'],
};

const normalize = (value?: string): string | null => (value ? value.toLowerCase() : null);

const hasAuthority = (userAuthorities: string[], required: string[]): boolean => {
    if (!required.length) {
        return true;
    }
    const authoritySet = new Set(userAuthorities);
    return required.some((req) => authoritySet.has(req));
};

const hasGroup = (userGroups: Array<{ id?: string; name?: string }>, required: string[]): boolean => {
    if (!required.length) {
        return true;
    }
    const normalizedRequired = new Set(required.map((value) => value.toLowerCase()));
    return userGroups.some((group) => {
        const idMatch = normalize(group.id);
        const nameMatch = normalize(group.name);
        return (idMatch && normalizedRequired.has(idMatch)) || (nameMatch && normalizedRequired.has(nameMatch));
    });
};

const evaluate = (user: UserSummary | undefined, config: AccessConfig): AccessCheck => {
    const authorities = user?.authorities ?? [];
    const groups = user?.userGroups ?? [];
    const allowed = hasAuthority(authorities, config.authorities) || hasGroup(groups, config.userGroups);
    return allowed
        ? { allowed: true }
        : { allowed: false, reason: `Requires membership in ${config.label} role or group.` };
};

export const buildAccessSummary = (user?: UserSummary): AccessSummary => ({
    builder: evaluate(user, BUILDER_ACCESS),
    dataEntry: evaluate(user, DATA_ENTRY_ACCESS),
});

export const accessConfigs = {
    builder: BUILDER_ACCESS,
    dataEntry: DATA_ENTRY_ACCESS,
};
