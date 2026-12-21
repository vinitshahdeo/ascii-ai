import { APP_NAME, REPO_URL } from '../brand';
import { usePageTheme } from '../lib/pageTheme';
import { Icon } from './Icon';

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="logo">
      <rect width="64" height="64" rx="16" fill="var(--logo-bg)" />
      <rect x="9" y="22" width="18" height="20" rx="4" fill="none" stroke="#fff" strokeWidth="3.5" />
      <rect x="37" y="22" width="18" height="20" rx="4" fill="#fff" />
      <path d="M27 32h7" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M31.5 27.5 36 32l-4.5 4.5" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ThemeToggle() {
  const [theme, setTheme] = usePageTheme();
  return (
    <button
      type="button"
      className="icon-button ghost"
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
    >
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
    </button>
  );
}

export function Header({ current }: { current: 'home' | 'app' | 'guide' }) {
  const link = (href: string, label: string, key: typeof current) => (
    <a href={href} aria-current={current === key ? 'page' : undefined}>
      {label}
    </a>
  );
  return (
    <header className={`site-header${current === 'app' ? ' site-header--app' : ''}`}>
      <div className="header-inner">
        <a className="brand" href="/">
          <Logo />
          <span>{APP_NAME}</span>
        </a>
        <nav aria-label="Main">
          {link('/app/', 'Editor', 'app')}
          {link('/guide/', 'Guide', 'guide')}
        </nav>
        <div className="header-actions">
          <a className="button icon-button ghost" href={REPO_URL} aria-label="Source code on GitHub" title="Source code on GitHub">
            <Icon name="github" />
          </a>
          <ThemeToggle />
          {current !== 'app' && (
            <a className="button primary small" href="/app/">
              Open the editor
            </a>
          )}
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <a className="brand brand--small" href="/">
          <Logo size={20} />
          <span>{APP_NAME}</span>
        </a>
        <p>Runs in your browser, with no sign-up and no analytics. {APP_NAME} is a working name.</p>
        <nav aria-label="Footer">
          <a href="/app/">Editor</a>
          <a href="/guide/">Guide</a>
          <a href={REPO_URL}>Source code</a>
        </nav>
      </div>
    </footer>
  );
}
