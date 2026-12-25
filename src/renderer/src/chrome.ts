// What the window knows of the user's own Chrome.
import { create } from 'zustand';
import type { ChromeState } from '../../shared/chrome-types';
import { useOffice } from './store';

export const ownChrome = window.ownChrome;
export const useChrome = create<ChromeState>()(() => ({ state: 'off', number: null, folder: '', old: false, tabs: [] }));

export async function startOwnChrome(): Promise<void> {
  ownChrome.subscribe((event) => {
    if (event.type === 'state') {
      // the user pressed the button in Chrome a moment ago, so the number comes to the front
      if (event.state.state === 'asks' && useChrome.getState().state !== 'asks') useOffice.setState({ window: { kind: 'chrome' } });
      useChrome.setState(event.state);
      return;
    }
    // the tab waits in the message box, like a page of the office's browser
    useOffice.setState((old) => ({ cargo: { ...old.cargo, tab: event.tab }, ...(old.chat === 'closed' && { chat: 'beside' as const }), window: null }));
  });
  useChrome.setState(await ownChrome.state());
}
