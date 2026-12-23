import type { EngineApi } from '../../shared/engine-types';

declare global {
  interface Window {
    /** Offered by the preload. The office does not use it yet; it still shows the labelled demo. */
    engine: EngineApi;
  }
}
