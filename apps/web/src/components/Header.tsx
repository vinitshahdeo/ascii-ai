import { APP_NAME } from '../brand';
import { usePageTheme } from '../lib/pageTheme';

export function Logo() {
  return (
    <svg width="26" height="26" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="var(--accent)" />
      <rect x="9" y="22" width="18" height="20" rx="4" fill="none" stroke="#fff" strokeWidth="3.5" />
      <rect x="37" y="22" width="18" height="20" rx="4" fill="#fff" />
      <path d="M27 32h7" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M31.5 27.5 36 32l-4.5 4.5" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Header({ current }: { current: 'home' | 'app' | 'guide' }) {
  const [theme, setTheme] = usePageTheme();
  const link = (href: string, label: string, key: typeof current) => (
    <a href={href} aria-current={current === key ? 'page' : undefined}>
      {label}
    </a>
  );
  return (
    <header className="site-header">
      <a className="brand" href="/">
        <Logo />
        <span>{APP_NAME}</span>
      </a>
      <nav aria-label="Main">
        {link('/app/', 'Editor', 'app')}
        {link('/guide/', 'Guide', 'guide')}
      </nav>
      <button
        type="button"
        className="icon-button"
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
      >
        {theme === 'dark' ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
          </svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
          </svg>
        )}
      </button>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="site-footer">
      <p>
        Runs entirely in your browser: no uploads, no accounts, no tracking. {APP_NAME} is a working name.
      </p>
    </footer>
  );
}
