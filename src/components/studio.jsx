/*
 * Studio: the building blocks of AVINYA's visual language. Big light stacked titles, huge thin numbers,
 * white square "key" buttons, a tilted dark-glass card floating over a glossy 3D illustration, horizontal
 * card rows with a "< >" pill, and a soft tray with a big-date timeline.
 */
import { Children, useId, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/** Big, light, stacked heading. Pass lines as an array to control the breaks. */
export function StackTitle({ lines, as: Tag = 'h2', className = '', id, headingRef, size = 'lg' }) {
  const sizes = {
    xl: 'text-[2.75rem] sm:text-6xl',
    lg: 'text-[2.4rem] sm:text-5xl',
    md: 'text-3xl sm:text-4xl',
  };
  return (
    <Tag
      id={id}
      ref={headingRef}
      tabIndex={headingRef ? -1 : undefined}
      className={`font-medium leading-[0.98] tracking-[-0.05em] text-ink outline-none ${sizes[size]} ${className}`}
    >
      {lines.map((line, index) => (
        <span key={index} className="block">
          {line}
        </span>
      ))}
    </Tag>
  );
}

/** A huge thin number with a small label under it ("3 / Conditions"). */
export function BigStat({ value, unit, label, className = '', size = 'lg' }) {
  return (
    <div className={className}>
      <p className={`num-display text-ink ${size === 'xl' ? 'text-7xl sm:text-8xl' : 'text-6xl sm:text-7xl'}`}>
        {value}
        {unit && <span className="ml-1 text-2xl font-normal tracking-normal text-ink-3">{unit}</span>}
      </p>
      <p className="mt-2 text-sm text-ink-2">{label}</p>
    </div>
  );
}

/** White square key with a label beneath (the "+ / −" buttons of the reference). */
export function KeyButton({ icon: Icon, label, onClick, href, tone = 'light', disabled = false, active = false, hideLabel = false, busy = false }) {
  const tones = {
    light: 'bg-surface text-ink shadow-card hover:shadow-float',
    red: 'bg-surface text-urgent-600 shadow-card hover:shadow-float',
    dark: 'bg-navy-800 text-white shadow-float hover:bg-black',
    sand: 'bg-sand-200 text-ink shadow-card hover:bg-sand-300',
    done: 'bg-mint-100 text-mint-800',
  };
  const square = (
    <span
      className={`flex h-14 w-14 items-center justify-center rounded-[1.15rem] transition duration-200 group-hover:-translate-y-0.5 group-active:scale-95 ${
        active ? tones.sand : tones[tone]
      }`}
    >
      {busy ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <Icon size={21} strokeWidth={1.9} aria-hidden="true" />}
    </span>
  );
  const text = <span className={`max-w-[5.5rem] text-center text-xs font-medium leading-tight text-ink-2 ${hideLabel ? 'sr-only' : ''}`}>{label}</span>;
  const className = 'group flex flex-col items-center gap-2 no-underline disabled:cursor-default disabled:opacity-60';
  if (href) {
    return (
      <a href={href} className={className}>
        {square}
        {text}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} disabled={disabled || busy} className={className} aria-pressed={active || undefined}>
      {square}
      {text}
    </button>
  );
}

/** Pale grey square with an icon in it (red for anything medical). */
export function IconTile({ icon: Icon, tone = 'red', size = 'md', className = '' }) {
  const tones = {
    red: 'bg-subtle text-urgent-600',
    ink: 'bg-subtle text-ink',
    white: 'bg-white text-urgent-600',
    sand: 'bg-sand-100 text-ink',
    sky: 'bg-sky-100 text-info-700',
    mint: 'bg-mint-50 text-mint-700',
  };
  const sizes = { sm: 'h-9 w-9 rounded-[0.8rem]', md: 'h-11 w-11 rounded-[0.95rem]', lg: 'h-14 w-14 rounded-[1.15rem]' };
  const iconSize = { sm: 16, md: 20, lg: 24 }[size];
  return (
    <span className={`inline-flex shrink-0 items-center justify-center ${sizes[size]} ${tones[tone]} ${className}`}>
      <Icon size={iconSize} strokeWidth={2} aria-hidden="true" />
    </span>
  );
}

/** Overlapping pastel circles with small icons, like the bottom of the reference cards. */
export function Orbs({ items, className = '' }) {
  const tones = { sand: 'bg-sand-200', sky: 'bg-sky-200', mint: 'bg-mint-100', blush: 'bg-urgent-100', white: 'bg-white' };
  return (
    <span className={`flex items-center ${className}`}>
      {items.map(({ icon: Icon, tone = 'sand', label }, index) => (
        <span
          key={index}
          title={label}
          className={`-ml-2 flex h-10 w-10 items-center justify-center rounded-full ring-[3px] ring-white first:ml-0 ${tones[tone]}`}
        >
          {Icon ? <Icon size={16} strokeWidth={2} aria-hidden="true" className="text-ink" /> : null}
          {label && <span className="sr-only">{label}</span>}
        </span>
      ))}
    </span>
  );
}

/** "Progress" circles on the glass card: overlapping translucent discs, one per step done. */
export function ProgressDiscs({ done = 0, total = 4 }) {
  return (
    <span className="flex items-center" aria-hidden="true">
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          style={{ width: 44 - index * 6, height: 44 - index * 6, zIndex: total - index }}
          className={`-ml-3 rounded-full first:ml-0 ${
            index < done ? 'bg-[radial-gradient(circle_at_35%_30%,#fff4dc,#e6c682)] shadow-[0_4px_10px_-4px_rgb(0_0_0/0.5)]' : 'bg-white/15'
          }`}
        />
      ))}
    </span>
  );
}

/**
 * The tilted dark-glass card. Icon tile top-left, a small label with a big number top-right, a title,
 * then a footer row. It floats gently.
 */
export function GlassCard({ icon: Icon, metaLabel, metaValue, title, subtitle, footerLabel, footer, corner, tilt = true, className = '', children }) {
  return (
    <div
      className={`glass-dark relative w-[min(19rem,82vw)] overflow-hidden rounded-[2rem] p-5 ${tilt ? '-rotate-[5deg]' : ''} ${className}`}
    >
      <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-52 w-52 rounded-full bg-urgent-500/20 blur-3xl" />
      <div className="relative flex items-start justify-between gap-3">
        {Icon && (
          <span className="flex h-14 w-14 items-center justify-center rounded-[1.15rem] bg-white text-urgent-600 shadow-[0_8px_20px_-8px_rgb(0_0_0/0.5)]">
            <Icon size={24} strokeWidth={2.1} aria-hidden="true" />
          </span>
        )}
        {(metaLabel || metaValue !== undefined) && (
          <div className="text-right">
            {metaLabel && <p className="text-xs font-medium text-white/60">{metaLabel}</p>}
            <p className="num-display text-5xl text-white">{metaValue}</p>
          </div>
        )}
      </div>
      {title && <p className="relative mt-6 text-[1.6rem] font-medium leading-[1.05] tracking-[-0.03em] text-white">{title}</p>}
      {subtitle && <p className="relative mt-1.5 text-sm text-white/65">{subtitle}</p>}
      {children && <div className="relative mt-4">{children}</div>}
      {(footer || corner || footerLabel) && (
        <div className="relative mt-5 flex items-end justify-between gap-3">
          <div className="min-w-0">
            {footerLabel && <p className="mb-2 text-xs font-medium text-white/60">{footerLabel}</p>}
            {footer}
          </div>
          {corner}
        </div>
      )}
    </div>
  );
}

/** Glossy 3D map pin with a medical plus: AVINYA's hero object. Decorative. */
export function Pin3D({ className = '', tone = 'red' }) {
  const id = `pin${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const body = tone === 'green' ? ['#9be3bd', '#3fb57a', '#1d7048', '#0f4a2e'] : ['#ff9da0', '#f0474d', '#c4232a', '#7e0f15'];
  return (
    <svg viewBox="0 0 200 250" className={className} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`${id}-body`} cx="34%" cy="26%" r="80%">
          <stop offset="0" stopColor={body[0]} />
          <stop offset="0.28" stopColor={body[1]} />
          <stop offset="0.68" stopColor={body[2]} />
          <stop offset="1" stopColor={body[3]} />
        </radialGradient>
        <radialGradient id={`${id}-core`} cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.7" stopColor="#f1f1f3" />
          <stop offset="1" stopColor="#cfcfd4" />
        </radialGradient>
        <linearGradient id={`${id}-rim`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0.55" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.28" />
        </linearGradient>
        <filter id={`${id}-blur`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        <filter id={`${id}-soft`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>
      {/* contact shadow */}
      <ellipse cx="100" cy="236" rx="46" ry="9" fill="#000" opacity="0.22" filter={`url(#${id}-blur)`} />
      {/* body */}
      <path d="M100 232C72 190 26 150 26 100a74 74 0 0 1 148 0c0 50-46 90-74 132z" fill={`url(#${id}-body)`} />
      <path d="M100 232C72 190 26 150 26 100a74 74 0 0 1 148 0c0 50-46 90-74 132z" fill={`url(#${id}-rim)`} />
      {/* specular highlights */}
      <ellipse cx="66" cy="62" rx="20" ry="32" transform="rotate(32 66 62)" fill="#fff" opacity="0.5" filter={`url(#${id}-soft)`} />
      <ellipse cx="58" cy="58" rx="6" ry="11" transform="rotate(32 58 58)" fill="#fff" opacity="0.85" />
      {/* core */}
      <circle cx="100" cy="100" r="40" fill="#000" opacity="0.18" filter={`url(#${id}-soft)`} />
      <circle cx="100" cy="98" r="38" fill={`url(#${id}-core)`} />
      <rect x="92" y="80" width="16" height="36" rx="5" fill={body[1]} />
      <rect x="82" y="90" width="36" height="16" rx="5" fill={body[1]} />
    </svg>
  );
}

/**
 * A soft 3D "stage": a tilted disc of rings the hero object stands on. `pulse` makes rings ripple out
 * (searching / listening).
 */
export function Stage({ pulse = false, tone = 'red', children, className = '' }) {
  const ring = tone === 'green' ? 'border-mint-500/35' : 'border-urgent-500/25';
  return (
    <div className={`relative flex items-end justify-center ${className}`}>
      <div aria-hidden="true" className="pointer-events-none absolute bottom-0 left-1/2 h-[46%] w-[120%] -translate-x-1/2 [perspective:900px]">
        <div className="absolute inset-0 [transform:rotateX(64deg)]">
          <span className="absolute inset-0 rounded-full bg-[radial-gradient(circle,rgb(255_255_255/0.95)_0%,rgb(255_255_255/0.5)_45%,transparent_70%)]" />
          <span className="absolute inset-[18%] rounded-full border border-white" />
          <span className="absolute inset-[32%] rounded-full border border-white/90" />
          {pulse && (
            <>
              <span className={`absolute inset-[10%] animate-ring-out rounded-full border ${ring}`} />
              <span className={`absolute inset-[10%] animate-ring-out rounded-full border ${ring} [animation-delay:1s]`} />
              <span className={`absolute inset-[10%] animate-ring-out rounded-full border ${ring} [animation-delay:2s]`} />
            </>
          )}
        </div>
      </div>
      <div className="relative">{children}</div>
    </div>
  );
}

/** Horizontal row of cards with a big title and the reference's white "< >" pill to scroll it. */
export function CardRow({ title, titleId, action, children, className = '', itemClassName = 'w-[15rem]' }) {
  const scroller = useRef(null);
  const count = Children.count(children);
  const scroll = (direction) => scroller.current?.scrollBy({ left: direction * 260, behavior: 'smooth' });
  return (
    <section aria-labelledby={titleId} className={className}>
      <div className="mb-4 flex items-end justify-between gap-4">
        <StackTitle lines={title} id={titleId} size="md" />
        <div className="flex items-center gap-2">
          {action}
          {count > 1 && (
            <span className="flex items-center rounded-full bg-surface p-1 shadow-card">
              <button type="button" onClick={() => scroll(-1)} className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-subtle" aria-label="Scroll left">
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <button type="button" onClick={() => scroll(1)} className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-subtle" aria-label="Scroll right">
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </span>
          )}
        </div>
      </div>
      <ul
        ref={scroller}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 pt-1 [mask-image:linear-gradient(to_right,#000_calc(100%-4rem),transparent)] sm:-mx-6 sm:px-6"
      >
        {Children.map(children, (child) => child && <li className={`shrink-0 snap-start ${itemClassName}`}>{child}</li>)}
      </ul>
    </section>
  );
}

/** A white reference-style card: icon tile, a small meta top-right, a two-line title, then content. */
export function MiniCard({ icon, iconTone = 'red', meta, title, children, footer, className = '', as: Tag = 'article', ...rest }) {
  return (
    <Tag className={`card flex h-full flex-col rounded-[1.9rem] p-4 ${className}`} {...rest}>
      <div className="flex items-start justify-between gap-3">
        {icon && <IconTile icon={icon} tone={iconTone} />}
        {meta && <span className="pt-1 text-right text-sm text-ink-2">{meta}</span>}
      </div>
      {title && <p className="mt-5 text-lg font-medium leading-[1.15] tracking-[-0.02em] text-ink">{title}</p>}
      {children && <div className="mt-2 flex-1 text-sm text-ink-2">{children}</div>}
      {footer && <div className="mt-4">{footer}</div>}
    </Tag>
  );
}

/** The soft side tray with a little handle on top and a big stacked title (the reference's right panel). */
export function Tray({ title, titleId, children, className = '' }) {
  return (
    <section aria-labelledby={titleId} className={`relative rounded-[2.5rem] bg-white/55 p-4 pt-9 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.9),0_30px_60px_-40px_rgb(0_0_0/0.25)] backdrop-blur-xl sm:p-5 sm:pt-10 ${className}`}>
      <span aria-hidden="true" className="absolute left-1/2 top-3 h-1.5 w-12 -translate-x-1/2 rounded-full bg-black/10" />
      {title && <StackTitle lines={title} id={titleId} size="md" className="mb-6 px-2" />}
      {children}
    </section>
  );
}

/** One row of a big-date timeline: small label + big thin number on the left, a card on the right. */
export function TimelineRow({ top, big, children }) {
  return (
    <li className="grid grid-cols-[5.4rem_minmax(0,1fr)] items-start gap-3">
      <span className="pt-2 text-right">
        <span className="block truncate text-xs text-ink-3">{top}</span>
        <span className="num-display block whitespace-nowrap text-[2rem]">{big}</span>
      </span>
      <div className="card rounded-[1.75rem] p-3.5">{children}</div>
    </li>
  );
}
