// What no page may do, whoever opened it: the user's tabs and the windows of the employees share these refusals.
import type { Event, OnBeforeRequestListenerDetails, Session } from 'electron';

export interface Refusal {
  /** Something was refused. */
  permission(what: string, from: string): void;
  protocol(what: string, from: string): void;
  /** Where a request goes instead, or null to refuse it. Left out, every web address is fine. */
  route?(url: string, main: boolean, contents: number | undefined): Promise<string | null>;
  /** For a page in the hands of an employee: whether the request may go out. Null when the page is only the user's. */
  held?(details: OnBeforeRequestListenerDetails): Promise<boolean> | null;
}

export const hostOf = (url: string): string => { try { return new URL(url).host; } catch { return ''; } };

/** The name of this app is nobody's business. `whole` leaves in that this is Electron. */
export const agentOf = (agent: string, whole = false): string => agent.replace(/ (?!Mozilla|AppleWebKit|Chrome|Safari)([\w-]+)\/[\w.-]+(?= |$)/g, (all, name: string) => (whole && name === 'Electron' ? all : ''));

/**
 * Google signs nobody in with a browser that calls itself plain Chrome and is not, so its sign-in page alone hears that this is
 * Electron. What was said there does not go along to where it leads next. Null: nothing changes.
 */
export function headersFor(url: string, headers: Record<string, string>, agent: string): Record<string, string> | null {
  const name = Object.keys(headers).find((one) => one.toLowerCase() === 'user-agent');
  if (!name) return null;
  let google = false;
  try { google = new URL(url).origin === 'https://accounts.google.com'; } catch { /* no address */ }
  const plain = agentOf(agent), whole = agentOf(agent, true), now = headers[name];
  const right = google && now === plain ? whole : !google && now === whole ? plain : now;
  return right === now ? null : { ...headers, [name]: right! };
}

/** Gives back what the browser was called before. */
export function guard(ses: Session, refused: Refusal): string {
  const agent = ses.getUserAgent();
  ses.setUserAgent(agentOf(agent));
  // writing to the clipboard after a click is what every "copy" button does; everything else is refused.
  // A page nobody sees may not even do that: the clipboard belongs to the user.
  const may = (permission: string): boolean => permission === 'clipboard-sanitized-write' && !refused.route;
  ses.setPermissionRequestHandler((contents, permission, callback) => {
    const fine = may(permission);
    if (!fine) (permission === 'openExternal' ? refused.protocol : refused.permission)(permission, hostOf(contents.getURL()));
    callback(fine);
  });
  ses.setPermissionCheckHandler((_contents, permission) => may(permission));
  ses.setDevicePermissionHandler(() => false);
  ses.setDisplayMediaRequestHandler(null);
  for (const kind of ['select-hid-device', 'select-serial-port', 'select-usb-device'] as const) {
    // the three events differ only in their details
    ses.on(kind as 'select-hid-device', (event: Event, ...rest: unknown[]) => {
      event.preventDefault();
      refused.permission(kind, '');
      (rest.at(-1) as (id: string) => void)('');
    });
  }
  ses.webRequest.onBeforeRequest((details, callback) => {
    if (!/^(https?|wss?|data|blob|about):/i.test(details.url)) {
      refused.protocol(details.url.split(':')[0]!, hostOf(details.referrer));
      return callback({ cancel: true });
    }
    const held = refused.held?.(details);
    if (held) return void held.catch(() => false).then((fine) => callback({ cancel: !fine }));
    if (!refused.route) return callback({});
    refused.route(details.url, details.resourceType === 'mainFrame', details.webContentsId).catch(() => null).then((to) => callback(to === null ? { cancel: true } : to === details.url ? {} : { redirectURL: to }));
  });
  return agent;
}
