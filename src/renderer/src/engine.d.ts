import type { BrowserApi } from '../../shared/browser-types';
import type { ChromeApi } from '../../shared/chrome-types';
import type { EngineApi } from '../../shared/engine-types';
import type { UpdatesApi } from '../../shared/update-types';

declare global {
  interface Window {
    /** Offered by the preload. */
    engine: EngineApi;
    browser: BrowserApi;
    ownChrome: ChromeApi;
    updates: UpdatesApi;
  }
}
