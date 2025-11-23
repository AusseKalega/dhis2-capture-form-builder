import React from 'react';
import './AppFooter.css';
import { APP_DEVELOPER, APP_NAME, APP_VERSION } from '../appMeta';
export const AppFooter = () => /*#__PURE__*/React.createElement("footer", {
  className: "app-footer"
}, /*#__PURE__*/React.createElement("span", null, APP_NAME, " \xB7 v", APP_VERSION), /*#__PURE__*/React.createElement("span", null, "Developer: ", APP_DEVELOPER));