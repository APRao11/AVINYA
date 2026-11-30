import { useEffect } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ArrowLeft, CircleHelp, House, ShieldCheck, Stethoscope } from 'lucide-react';
import { HelpIconButton, useHelp } from './Help.jsx';
import { AppIcon, Wordmark } from './Logo.jsx';

const NAV = [
  { to: '/', label: 'Home', icon: House, match: (path) => path === '/' },
  { to: '/responder', label: 'Responder', icon: Stethoscope, match: (path) => path.startsWith('/responder') },
  { to: '/admin', label: 'Admin', icon: ShieldCheck, match: (path) => path.startsWith('/admin') },
];

function NavItem({ item, variant }) {
  const { pathname } = useLocation();
  const active = item.match(pathname);
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      aria-current={active ? 'page' : undefined}
      className={`group flex flex-col items-center gap-1 no-underline ${variant === 'rail' ? 'py-2' : 'flex-1 py-2'}`}
    >
      <span
        className={`flex h-8 w-16 items-center justify-center rounded-full transition-colors ${
          active ? 'bg-mint-100 text-navy-900' : 'text-ink-3 group-hover:bg-navy-50 group-hover:text-ink'
        }`}
      >
        <Icon size={22} aria-hidden="true" strokeWidth={active ? 2.4 : 2} />
      </span>
      <span className={`text-xs font-bold ${active ? 'text-ink' : 'text-ink-3'}`}>{item.label}</span>
    </NavLink>
  );
}

function BottomNav() {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-[1100] border-t border-white/60 bg-white/75 backdrop-blur-md pb-[env(safe-area-inset-bottom)] shadow-nav lg:hidden"
    >
      <div className="mx-auto flex max-w-md">
        {NAV.map((item) => (
          <NavItem key={item.to} item={item} variant="bar" />
        ))}
      </div>
    </nav>
  );
}

function NavRail() {
  const { openHelp } = useHelp();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-y-0 left-0 z-[1100] hidden w-[88px] flex-col items-center border-r border-white/60 bg-white/65 backdrop-blur-md py-5 lg:flex"
    >
      <Link to="/" aria-label="AVINYA home" className="mb-8 rounded-2xl">
        <AppIcon size={44} />
      </Link>
      <div className="flex flex-col gap-3">
        {NAV.map((item) => (
          <NavItem key={item.to} item={item} variant="rail" />
        ))}
      </div>
      <button type="button" onClick={openHelp} className="mt-auto flex flex-col items-center gap-1 text-ink-3 hover:text-ink">
        <span className="flex h-8 w-16 items-center justify-center rounded-full hover:bg-navy-50">
          <CircleHelp size={22} aria-hidden="true" />
        </span>
        <span className="text-xs font-bold">Help</span>
      </button>
    </nav>
  );
}

/** App bar. Shows the wordmark (home) or a title with an optional back arrow. */
export function TopBar({ title, back, actions, logo = false, transparent = false }) {
  return (
    <header className={`sticky top-0 z-[1050] ${transparent ? '' : 'bg-white/60 backdrop-blur-md'}`}>
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-1 px-2 sm:px-4">
        {back && (
          <Link to={back} className="icon-btn" aria-label="Back">
            <ArrowLeft size={22} aria-hidden="true" />
          </Link>
        )}
        {logo ? (
          <Link to="/" aria-label="AVINYA home" className="ml-2 rounded-xl">
            <Wordmark iconClassName="lg:hidden" />
          </Link>
        ) : (
          <h1 className={`truncate text-xl ${back ? '' : 'ml-2'}`}>{title}</h1>
        )}
        <div className="ml-auto flex items-center gap-1">
          {actions}
          <HelpIconButton className="lg:hidden" />
        </div>
      </div>
    </header>
  );
}

/**
 * Standard app frame: top bar, content, bottom navigation on phones and a navigation rail
 * on desktop. `bare` drops the top bar for screens that draw their own header (e.g. maps).
 */
export default function AppShell({ children, pageTitle, topBar, bare = false }) {
  useEffect(() => {
    if (pageTitle) document.title = pageTitle;
  }, [pageTitle]);

  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only-focusable fixed left-3 top-3 z-[2000] rounded-full bg-navy-900 px-4 py-2 font-bold text-white"
      >
        Skip to main content
      </a>
      <NavRail />
      <div className="lg:pl-[88px]">
        {!bare && (topBar ?? <TopBar logo />)}
        <main id="main" tabIndex={-1} className="pb-[calc(6rem+env(safe-area-inset-bottom))] outline-none lg:pb-10">
          {children}
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
