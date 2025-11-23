import React, { ReactElement } from 'react';
import './AppFooter.css';
import { APP_DEVELOPER, APP_NAME, APP_VERSION } from '../appMeta';

export const AppFooter = (): ReactElement => (
    <footer className="app-footer">
        <span>
            {APP_NAME} · v{APP_VERSION}
        </span>
        <span>Developer: {APP_DEVELOPER}</span>
    </footer>
);
