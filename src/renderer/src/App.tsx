import { Canvas } from '@react-three/fiber';
import { Component, Suspense, useEffect, type ReactNode } from 'react';
import { PCFShadowMap } from 'three';
import { Panel } from './Panel';
import { Office } from './scene/Office';
import { isDefaultView, useView } from './view';

class SceneBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  override state = { error: null as string | null };
  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  override render() {
    return this.state.error ? <div className="status">3D scene failed: {this.state.error}</div> : this.props.children;
  }
}

export function App() {
  const atDefault = useView((state) => isDefaultView(state.goal));
  const reset = useView((state) => state.reset);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Home' || event.key === '0') reset();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reset]);

  return (
    <>
      <SceneBoundary>
        <Canvas
          shadows={{ type: PCFShadowMap }}
          dpr={[1, 1.5]}
          camera={{ manual: true, near: 0.3, far: 60 }}
          gl={{ antialias: false, powerPreference: 'high-performance' }}
        >
          <Suspense fallback={null}>
            <Office />
          </Suspense>
        </Canvas>
      </SceneBoundary>
      <Panel />
      <div className="brand">Bot Office</div>
      <div className="views">
        <button
          type="button"
          onClick={reset}
          aria-pressed={atDefault}
          aria-label="نمای اصلی · Default view"
          title="نمای اصلی · Default view (Home)"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M3 9.5 10 3.5l7 6M5.5 8v8h9V8" />
          </svg>
        </button>
      </div>
    </>
  );
}
