import type { BrowserApi } from '../../shared/browser-types';
import type { EngineApi } from '../../shared/engine-types';

declare global {
  interface Window {
    /** Offered by the preload. */
    engine: EngineApi;
    browser: BrowserApi;
  }
}
