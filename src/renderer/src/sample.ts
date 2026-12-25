// What the window does differently in the sample day: it writes the first message, and says all the time that this is a sample.
import { SAMPLE_MESSAGE } from '../../shared/sample';
import { act, engine, useOffice } from './store';

export const sample = new URLSearchParams(location.search).has('sample');

/** The message stands in the box for a moment before it is sent, so that one sees where one would write. */
const READING = 2600;
const PATIENCE = 15_000;

/** Begins the day once the office can be seen. A page that starts again in the middle does not begin it twice. */
export function beginDay(): void {
  const { state, conversationId, timeline } = useOffice.getState();
  if (!sample || !conversationId || timeline.length) return;
  const message = SAMPLE_MESSAGE[state.settings.language];
  useOffice.setState({ chat: 'beside', draft: message });
  const began = performance.now();
  const look = setInterval(() => {
    if (!document.querySelector('.label[style*="visible"]') && performance.now() - began < PATIENCE) return;
    clearInterval(look);
    setTimeout(() => {
      void act(() => engine.sendToPm(conversationId, message));
      if (useOffice.getState().draft === message) useOffice.setState({ draft: '' });
    }, READING);
  }, 100);
}
