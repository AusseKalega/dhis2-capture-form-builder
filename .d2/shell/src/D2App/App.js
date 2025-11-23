import React, { useMemo } from 'react';
import { useDataQuery } from '@dhis2/app-runtime';
import { LandingPage, SchemaWorkbench } from './components';
import { SchemaPreview } from './components/SchemaPreview';
import { buildAccessSummary } from './accessControl';
const userQuery = {
  me: {
    resource: 'me',
    params: {
      fields: 'id,displayName,userGroups[id,name],authorities'
    }
  }
};
const FullScreenMessage = ({
  message,
  tone = 'info'
}) => /*#__PURE__*/React.createElement("div", {
  style: {
    display: 'flex',
    minHeight: '100vh',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#f8fafc',
    color: tone === 'error' ? '#b91c1c' : '#0f172a',
    fontSize: '1rem',
    fontWeight: 600
  }
}, message);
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
  var _params$get;
  const params = new URLSearchParams(window.location.search);
  const mode = (_params$get = params.get('mode')) !== null && _params$get !== void 0 ? _params$get : 'landing';
  const {
    loading,
    error,
    data
  } = useDataQuery(userQuery);
  const user = data === null || data === void 0 ? void 0 : data.me;
  const access = useMemo(() => buildAccessSummary(user), [user]);
  if (loading) {
    return /*#__PURE__*/React.createElement(FullScreenMessage, {
      message: "Loading your access\u2026"
    });
  }
  if (error) {
    return /*#__PURE__*/React.createElement(FullScreenMessage, {
      tone: "error",
      message: "Unable to verify user access."
    });
  }
  if (mode === 'builder') {
    var _access$builder$reaso;
    return access.builder.allowed ? /*#__PURE__*/React.createElement(SchemaWorkbench, null) : /*#__PURE__*/React.createElement(FullScreenMessage, {
      tone: "error",
      message: (_access$builder$reaso = access.builder.reason) !== null && _access$builder$reaso !== void 0 ? _access$builder$reaso : 'Builder access denied.'
    });
  }
  if (mode === 'preview') {
    var _access$dataEntry$rea;
    return access.dataEntry.allowed ? /*#__PURE__*/React.createElement(SchemaPreview, null) : /*#__PURE__*/React.createElement(FullScreenMessage, {
      tone: "error",
      message: (_access$dataEntry$rea = access.dataEntry.reason) !== null && _access$dataEntry$rea !== void 0 ? _access$dataEntry$rea : 'Data-entry access denied.'
    });
  }
  return /*#__PURE__*/React.createElement(LandingPage, {
    user: user,
    access: access,
    onNavigate: navigateToMode
  });
};
export default App;