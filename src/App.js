import React, { useMemo } from 'react';
import { useDataQuery } from '@dhis2/app-runtime';
import { LandingPage, SchemaWorkbench } from './components';
import { SchemaPreview } from './components/SchemaPreview';
import { buildAccessSummary } from './accessControl';

const userQuery = {
	me: {
		resource: 'me',
		params: {
			fields: 'id,displayName,userGroups[id,name],authorities',
		},
	},
};

const FullScreenMessage = ({ message, tone = 'info' }) => (
	<div
		style={{
			display: 'flex',
			minHeight: '100vh',
			alignItems: 'center',
			justifyContent: 'center',
			background: '#f8fafc',
			color: tone === 'error' ? '#b91c1c' : '#0f172a',
			fontSize: '1rem',
			fontWeight: 600,
		}}
	>
		{message}
	</div>
);

const navigateToMode = (mode, params = {}) => {
	const url = new URL(window.location.href);
	if (mode) {
		url.searchParams.set('mode', mode);
	} else {
		url.searchParams.delete('mode');
	}
	Object.entries(params).forEach(([key, value]) => {
		if (value) {
			url.searchParams.set(key, value);
		} else {
			url.searchParams.delete(key);
		}
	});
	window.location.assign(url.toString());
};

const App = () => {
	const params = new URLSearchParams(window.location.search);
	const mode = params.get('mode') ?? 'landing';
	const { loading, error, data } = useDataQuery(userQuery);
	const user = data?.me;
	const access = useMemo(() => buildAccessSummary(user), [user]);

	if (loading) {
		return <FullScreenMessage message="Loading your access…" />;
	}

	if (error) {
		return <FullScreenMessage tone="error" message="Unable to verify user access." />;
	}

	if (mode === 'builder') {
		return access.builder.allowed ? (
			<SchemaWorkbench />
		) : (
			<FullScreenMessage tone="error" message={access.builder.reason ?? 'Builder access denied.'} />
		);
	}

	if (mode === 'preview') {
		return access.dataEntry.allowed ? (
			<SchemaPreview />
		) : (
			<FullScreenMessage tone="error" message={access.dataEntry.reason ?? 'Data-entry access denied.'} />
		);
	}

	return <LandingPage user={user} access={access} onNavigate={navigateToMode} />;
};

export default App;
