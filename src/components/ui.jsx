import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, OctagonAlert, Phone, X } from 'lucide-react';

/* ---------------- Notice (inline) ---------------- */

const NOTICE = {
  info: { box: 'bg-sky-50/90', icon: Info, iconClass: 'text-info-700' },
  ok: { box: 'bg-mint-50/90', icon: CheckCircle2, iconClass: 'text-mint-700' },
  warn: { box: 'bg-sand-50/95', icon: AlertTriangle, iconClass: 'text-warn-700' },
  error: { box: 'bg-urgent-50/95', icon: OctagonAlert, iconClass: 'text-urgent-700' },
};

export function Notice({ tone = 'info', title, children, action, icon, className = '', live = true }) {
  const style = NOTICE[tone] ?? NOTICE.info;
  const Icon = icon ?? style.icon;
  const role = live ? (tone === 'error' ? 'alert' : 'status') : undefined;
  return (
    <div role={role} className={`flex gap-3 rounded-[1.5rem] p-3.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.8)] backdrop-blur-md ${style.box} ${className}`}>
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[0.9rem] bg-white ${style.iconClass}`}>
        <Icon size={19} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 self-center text-sm">
        {title && <p className="text-base font-medium text-ink">{title}</p>}
        {children && <div className={title ? 'mt-0.5 text-ink-2' : 'text-ink'}>{children}</div>}
        {action && <div className="mt-3">{action}</div>}
      </div>
    </div>
  );
}

export function Spinner({ size = 20, className = '', label }) {
  return (
    <>
      <Loader2 size={size} aria-hidden="true" className={`animate-spin ${className}`} />
      {label && <span className="sr-only">{label}</span>}
    </>
  );
}

export function LiveAnnouncer({ message, politeness = 'polite' }) {
  return (
    <div aria-live={politeness} aria-atomic="true" className="sr-only">
      {message}
    </div>
  );
}

/* ---------------- Avatar ---------------- */

const AVATAR_TINTS = [
  'bg-sand-200 text-ink',
  'bg-sky-200 text-ink',
  'bg-mint-100 text-mint-800',
  'bg-urgent-100 text-urgent-700',
];

export function initialsOf(name = '') {
  return (
    name
      .replace(/^(dr\.?\s+)/i, '')
      .split(/\s+/)
      .filter((part) => /^[a-z]/i.test(part))
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('') || '?'
  );
}

export function Avatar({ name, size = 44, className = '' }) {
  const hash = [...(name ?? '')].reduce((total, char) => total + char.charCodeAt(0), 0);
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${AVATAR_TINTS[hash % AVATAR_TINTS.length]} ${className}`}
    >
      {initialsOf(name)}
    </span>
  );
}

/* ---------------- Switch ---------------- */

export function Switch({ checked, onChange, disabled, label, busy }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-9 w-16 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
        checked ? 'bg-mint-500' : 'bg-line-strong'
      }`}
    >
      <span
        className={`absolute top-1 flex h-7 w-7 items-center justify-center rounded-full bg-white shadow transition-[left] ${
          checked ? 'left-8' : 'left-1'
        }`}
      >
        {busy && <Loader2 size={16} aria-hidden="true" className="animate-spin text-ink-3" />}
      </span>
    </button>
  );
}

/* ---------------- Sheets (pop-ups) ---------------- */

/**
 * Bottom sheet on phones, centered dialog on larger screens. Built on <dialog> for focus
 * trapping and Escape handling. Focus goes to [data-autofocus] if present, otherwise the title.
 */
export function Sheet({ open, onClose, labelledBy, label, children, wide = false, dismissible = true }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Land on the title (announced, no accidental activation) unless a control asks for focus.
      const preferred = dialog.querySelector('[data-autofocus]');
      const heading = labelledBy ? document.getElementById(labelledBy) : null;
      if (preferred) preferred.focus();
      else if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus();
      }
    }
    if (!open && dialog.open) dialog.close();
  }, [open, labelledBy]);

  return (
    <dialog
      ref={ref}
      className={`sheet ${wide ? 'sheet-wide' : ''}`}
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : label}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) onClose?.();
      }}
      onClick={(event) => {
        if (event.target === ref.current && dismissible) onClose?.();
      }}
    >
      <div className="sheet-handle" aria-hidden="true" />
      <div className="max-h-[calc(92dvh-1rem)] overflow-y-auto overscroll-contain">{open ? children : null}</div>
    </dialog>
  );
}

const CONFIRM_TONES = {
  dark: { button: 'btn-dark', iconBox: 'bg-subtle text-urgent-600' },
  mint: { button: 'btn-dark', iconBox: 'bg-mint-50 text-mint-700' },
  warn: { button: 'btn-dark', iconBox: 'bg-sand-100 text-warn-700' },
};

/** Confirmation pop-up for irreversible actions. Focus starts on Cancel, the safe choice. */
export function ConfirmSheet({
  open,
  icon: Icon,
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'dark',
  busy = false,
  onConfirm,
  onCancel,
}) {
  const titleId = useId();
  const style = CONFIRM_TONES[tone] ?? CONFIRM_TONES.dark;
  return (
    <Sheet open={open} onClose={busy ? undefined : onCancel} labelledBy={titleId} dismissible={!busy}>
      <div className="px-6 pb-6 pt-5 sm:px-7 sm:pt-7">
        {Icon && (
          <span className={`mb-5 flex h-16 w-16 items-center justify-center rounded-[1.35rem] ${style.iconBox}`}>
            <Icon size={28} aria-hidden="true" />
          </span>
        )}
        <h2 id={titleId} className="text-3xl font-medium leading-[1.02] tracking-[-0.045em]">
          {title}
        </h2>
        <div className="mt-3 space-y-2 text-ink-2">{children}</div>
        <div className="mt-7 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-soft btn-lg" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button type="button" className={`btn btn-lg ${style.button}`} onClick={onConfirm} disabled={busy}>
            {busy && <Spinner size={20} />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </Sheet>
  );
}

/* ---------------- Snackbar ---------------- */

export function useSnackbar() {
  const [snack, setSnack] = useState(null);
  const timer = useRef(null);
  const show = useCallback((tone, text) => {
    clearTimeout(timer.current);
    setSnack({ tone, text, id: Date.now() + Math.random() });
    if (tone !== 'error') timer.current = setTimeout(() => setSnack(null), 6500);
  }, []);
  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setSnack(null);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return { snack, show, hide };
}

const SNACK_ICON = {
  ok: { icon: CheckCircle2, className: 'text-mint-400' },
  info: { icon: Info, className: 'text-info-200' },
  warn: { icon: AlertTriangle, className: 'text-warn-200' },
  error: { icon: OctagonAlert, className: 'text-urgent-100' },
};

export function Snackbar({ snack, onClose, aboveNav = true }) {
  const style = SNACK_ICON[snack?.tone] ?? SNACK_ICON.info;
  const Icon = style.icon;
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className={`pointer-events-none fixed inset-x-0 z-[1200] flex justify-center px-4 lg:bottom-6 lg:pl-[7.5rem] ${
        aboveNav ? 'bottom-[calc(6.25rem+env(safe-area-inset-bottom))]' : 'bottom-[calc(7rem+env(safe-area-inset-bottom))]'
      }`}
    >
      {snack && (
        <div
          key={snack.id}
          className="glass-dark pointer-events-auto flex w-full max-w-lg animate-snack-in items-start gap-3 rounded-[1.4rem] py-3 pl-4 pr-2 text-white"
        >
          <Icon size={22} aria-hidden="true" className={`mt-0.5 shrink-0 ${style.className}`} />
          <p className="flex-1 py-0.5 text-sm font-medium">{snack.text}</p>
          <button type="button" onClick={onClose} className="icon-btn -my-1 h-9 w-9 text-white hover:bg-white/10" aria-label="Dismiss message">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------------- Call 108 ---------------- */

export function Call108Pill() {
  return (
    <a href="tel:108" className="btn btn-urgent btn-sm min-h-10 px-4" aria-label="Call 108 ambulance">
      <Phone size={17} aria-hidden="true" />
      Call 108
    </a>
  );
}

/* ---------------- Bottom action bar ---------------- */

/** Sticky action area within thumb reach, like a native app's primary button. */
export function BottomBar({ children, className = '' }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[1040] bg-linear-to-t from-bg via-bg/85 to-transparent px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-10 [&>*]:pointer-events-auto">
      <div className={`mx-auto max-w-xl ${className}`}>{children}</div>
    </div>
  );
}

/* ---------------- Empty state ---------------- */

export function EmptyState({ icon: Icon, title, children, action, className = '' }) {
  return (
    <div className={`flex flex-col items-center px-6 py-10 text-center ${className}`}>
      {Icon && (
        <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-[1.35rem] bg-subtle text-ink-2">
          <Icon size={28} aria-hidden="true" />
        </span>
      )}
      <p className="text-lg font-semibold">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-ink-3">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
