import { useEffect, useState } from 'react';

export type PageTheme = 'light' | 'dark';

function current(): PageTheme {
  if (typeof document === 'undefined') return 'light'; // prerendering
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

/** Site light/dark theme, stored locally. */
export function usePageTheme(): [PageTheme, (t: PageTheme) => void] {
  const [theme, setTheme] = useState<PageTheme>(current);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('page-theme', theme);
    } catch {
      /* private mode */
    }
  }, [theme]);
  return [theme, setTheme];
}
