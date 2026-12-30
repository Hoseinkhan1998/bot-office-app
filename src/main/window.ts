import type { BrowserWindow } from 'electron';

/** Brings the window before the user, wherever it was. */
export function toFront(window: BrowserWindow | null): void {
  if (window?.isMinimized()) window.restore();
  window?.show();
  window?.focus();
}
