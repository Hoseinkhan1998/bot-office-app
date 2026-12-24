import type { EngineApi } from '../../shared/engine-types';

declare global {
  interface Window {
    /** Offered by the preload. */
    engine: EngineApi;
  }
}
