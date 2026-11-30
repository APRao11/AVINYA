/** App icon: a white location pin holding a red "plus" (medical help, right where you are) on graphite. */
export function AppIcon({ size = 36, className = '' }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false" className={className}>
      <rect width="64" height="64" rx="20" fill="var(--color-navy-800)" />
      <path
        d="M32 12c-8.6 0-15.5 6.8-15.5 15.3 0 10.9 13.2 23.2 14.3 24.2.7.6 1.7.6 2.4 0 1.1-1 14.3-13.3 14.3-24.2C47.5 18.8 40.6 12 32 12z"
        fill="#fff"
      />
      <path d="M32 20.5v13.6M25.2 27.3h13.6" stroke="var(--color-urgent-600)" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

/** "avinya+" in the light, tight type of the app, with the plus in red. */
export function Wordmark({ size = 34, iconClassName = '' }) {
  return (
    <span className="flex items-center gap-2.5">
      <AppIcon size={size} className={iconClassName} />
      <span className="text-xl font-semibold tracking-[-0.04em] text-ink">
        avinya<span className="text-urgent-600">+</span>
      </span>
    </span>
  );
}
