import { app } from 'electron';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { APP_ID, CHECK_TOAST_ID, TOAST_ID } from '../shared/app-id';

const NAME = 'Bot Office';

/** Put on this computer by the installer, which leaves its uninstaller beside the program. An unpacked folder has none. */
export const INSTALLED = app.isPackaged && existsSync(join(dirname(app.getPath('exe')), `Uninstall ${app.getName()}.exe`));

/**
 * Tells Windows who we are. Electron writes "<name of the app>.lnk" in the Start menu as soon as anybody asks it about
 * notifications, and lets it point to the program that runs. For an unpacked folder that would bend the shortcut of the installed
 * app, so only the installed one may notify (see `notify` in engine.ts), and any other copy also has another id.
 * `npm run dist -- --check` builds the app under another name, which must share nothing with the real one.
 */
export function introduce(): void {
  if (!app.isPackaged) return;
  const real = app.getName() === NAME;
  app.setAppUserModelId(!real ? `${APP_ID}.check` : INSTALLED ? APP_ID : `${APP_ID}.unpacked`);
  // without this Electron makes up another one for every shortcut that the installer writes
  if (INSTALLED) app.setToastActivatorCLSID(real ? TOAST_ID : CHECK_TOAST_ID);
}
