import { Excalidraw } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import { useEffect, useState } from 'react';
import type { ExcalidrawElement } from '@ascii-ai/core';

type ExcalidrawProps = Parameters<typeof Excalidraw>[0];
type ExcalidrawAPI = Parameters<NonNullable<ExcalidrawProps['excalidrawAPI']>>[0];

/** One-way: the canvas starts from the current diagram; later text edits do not flow into it. */
export default function CanvasEditor({ elements, theme }: { elements: ExcalidrawElement[]; theme: 'light' | 'dark' }) {
  const [api, setApi] = useState<ExcalidrawAPI | null>(null);
  const initialData = {
    elements,
    appState: { viewBackgroundColor: '#ffffff' },
  } as unknown as ExcalidrawProps['initialData'];

  // Fit the whole diagram in view once Excalidraw has loaded the scene, without zooming in past 100%.
  useEffect(() => {
    if (!api) return;
    let frame = 0;
    let tries = 0;
    const fit = () => {
      if (!api.getSceneElements().length && tries++ < 120) {
        frame = requestAnimationFrame(fit);
        return;
      }
      api.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.9 });
      const zoom = api.getAppState().zoom;
      if (zoom.value > 1) {
        api.updateScene({ appState: { zoom: { value: 1 as typeof zoom.value } } });
        api.scrollToContent();
      }
    };
    frame = requestAnimationFrame(fit);
    return () => cancelAnimationFrame(frame);
  }, [api]);

  return (
    <div className="canvas-host" data-testid="canvas">
      <Excalidraw
        initialData={initialData}
        theme={theme}
        excalidrawAPI={(a) => {
          (window as unknown as { __excalidrawAPI?: unknown }).__excalidrawAPI = a;
          setApi(a);
        }}
      />
    </div>
  );
}
