/**
 * The name under which Windows knows this app: its installer, its shortcuts and its notifications.
 * It must NEVER change after the first release. With another one Windows takes the next version for a different app, installs it
 * beside the old one and leaves the old one behind. `electron-builder.config.mjs` reads it from this line.
 */
export const APP_ID = 'app.botoffice.desktop';

/** Under this name Windows finds the app again when somebody clicks one of its notifications. */
export const TOAST_ID = '{E1093245-6968-4FDC-82A2-74E2764DA94F}';
/** The same for the build that checks install. */
export const CHECK_TOAST_ID = '{E1093245-6968-4FDC-82A2-74E2764DA950}';
