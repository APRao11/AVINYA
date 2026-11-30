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

/** Desktop: a square tile in the floating sidebar, sand when active, with a name tooltip on hover. */
function RailItem({ item }) {
  const { pathname } = useLocation();
  const active = item.match(pathname);
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      aria-current={active ? 'page' : undefined}
      className={`group relative flex h-[3.25rem] w-[3.25rem] items-center justify-center rounded-[1.1rem] transition-colors ${
        active ? 'bg-sand-200 text-ink' : 'text-ink-3 hover:bg-subtle hover:text-ink'
      }`}
    >
      <Icon size={21} strokeWidth={active ? 2.2 : 1.9} aria-hidden="true" />
      <span className="sr-only">{item.label}</span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-[calc(100%+0.75rem)] top-1/2 -translate-y-1/2 translate-x-1 whitespace-nowrap rounded-xl bg-navy-800 px-2.5 py-1.5 text-xs font-semibold text-white opacity-0 shadow-float transition group-hover:translate-x-0 group-hover:opacity-100"
      >
        {item.label}
      </span>
    </NavLink>
  );
}

function NavRail() {
  const { openHelp } = useHelp();
  return (
    <nav aria-label="Main" className="fixed inset-y-0 left-0 z-[1100] hidden w-[7.5rem] flex-col items-center gap-5 py-7 lg:flex">
      <Link to="/" aria-label="AVINYA home" className="rounded-2xl transition hover:scale-105">
        <AppIcon size={48} />
      </Link>
      <div className="flex flex-1 flex-col items-center gap-2 rounded-[2rem] bg-surface p-2.5 shadow-card">
        {NAV.map((item) => (
          <RailItem key={item.to} item={item} />
        ))}
        <span className="my-1 h-px w-8 bg-line" aria-hidden="true" />
        <button
          type="button"
          onClick={openHelp}
          aria-haspopup="dialog"
          className="group relative mt-auto flex h-[3.25rem] w-[3.25rem] items-center justify-center rounded-[1.1rem] text-ink-3 transition-colors hover:bg-subtle hover:text-ink"
        >
          <CircleHelp size={21} strokeWidth={1.9} aria-hidden="true" />
          <span className="sr-only">Help</span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-[calc(100%+0.75rem)] top-1/2 -translate-y-1/2 translate-x-1 whitespace-nowrap rounded-xl bg-navy-800 px-2.5 py-1.5 text-xs font-semibold text-white opacity-0 shadow-float transition group-hover:translate-x-0 group-hover:opacity-100"
          >
            Help
          </span>
        </button>
      </div>
    </nav>
  );
}

/** Phones: a floating white pill at the bottom, the active item sitting in a sand tile. */
function BottomNav() {
  const { pathname } = useLocation();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-[1100] px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden"
    >
      <div className="mx-auto flex max-w-sm gap-1 rounded-[1.75rem] bg-surface p-1.5 shadow-nav ring-1 ring-black/[0.03]">
        {NAV.map((item) => {
          const active = item.match(pathname);
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-1 flex-col items-center gap-0.5 rounded-[1.3rem] py-2 no-underline transition-colors ${
                active ? 'bg-sand-200 text-ink' : 'text-ink-3'
              }`}
            >
              <Icon size={21} strokeWidth={active ? 2.2 : 1.9} aria-hidden="true" />
              <span className="text-[0.7rem] font-semibold">{item.label}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}

/** App bar. Shows the wordmark (home) or a title with an optional square back key. */
export function TopBar({ title, back, actions, logo = false, transparent = false }) {
  return (
    <header className={`sticky top-0 z-[1050] ${transparent ? '' : 'glass lg:bg-transparent lg:backdrop-blur-none'}`}>
      <div className="mx-auto flex h-[4.5rem] max-w-6xl items-center gap-3 px-4 sm:px-6">
        {back && (
          <Link to={back} className="icon-btn icon-btn-float" aria-label="Back">
            <ArrowLeft size={20} aria-hidden="true" />
          </Link>
        )}
        {logo ? (
          <Link to="/" aria-label="AVINYA home" className="rounded-xl lg:hidden">
            <Wordmark size={36} />
          </Link>
        ) : (
          <h1 className="truncate text-xl">{title}</h1>
        )}
        <div className="ml-auto flex items-center gap-2">
          {actions}
          <HelpIconButton className="icon-btn-float lg:hidden" />
        </div>
      </div>
    </header>
  );
}

/**
 * Standard app frame: floating sidebar on desktop, floating bottom bar on phones.
 * `bare` drops the top bar for screens that draw their own header.
 */
export default function AppShell({ children, pageTitle, topBar, bare = false }) {
  useEffect(() => {
    if (pageTitle) document.title = pageTitle;
  }, [pageTitle]);

  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only-focusable fixed left-3 top-3 z-[2000] rounded-xl bg-navy-900 px-4 py-2 font-semibold text-white"
      >
        Skip to main content
      </a>
      <NavRail />
      <div className="lg:pl-[7.5rem]">
        {!bare && (topBar ?? <TopBar logo />)}
        <main id="main" tabIndex={-1} className="animate-rise pb-[calc(7rem+env(safe-area-inset-bottom))] outline-none lg:pb-10">
          {children}
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
