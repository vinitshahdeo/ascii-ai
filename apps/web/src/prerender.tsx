import { renderToString } from 'react-dom/server';
import { ToastProvider } from './components/Toast';
import { Guide } from './pages/guide';
import { Landing } from './pages/landing';

/** Static HTML for a page at build time; undefined for pages that only work in the browser (the editor). */
export function prerender(path: string): string | undefined {
  if (path === '/') return renderToString(<Landing />);
  if (path === '/guide/')
    return renderToString(
      <ToastProvider>
        <Guide />
      </ToastProvider>,
    );
  return undefined;
}
