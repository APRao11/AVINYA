import { Ambulance, Check, ShieldHalf, Star } from 'lucide-react';
import { Spinner } from '../../components/ui.jsx';

const ROLE_STYLES = {
  primary: {
    label: 'Primary responder',
    short: 'Primary',
    icon: Star,
    className: 'bg-navy-800 text-white [&_svg]:text-sand-200',
  },
  secondary: {
    label: 'Backup responder',
    short: 'Backup',
    icon: ShieldHalf,
    className: 'bg-sky-200 text-ink',
  },
};

/** The responder's role on an emergency, as a solid, easy-to-spot pill. */
export function RoleBadge({ role, size = 'md', short = false, className = '' }) {
  const style = ROLE_STYLES[role];
  if (!style) return null;
  const Icon = style.icon;
  const sizing = size === 'lg' ? 'px-3.5 py-1.5 text-sm gap-1.5' : size === 'sm' ? 'px-2 py-0.5 text-[0.7rem] gap-1' : 'px-2.5 py-1 text-xs gap-1.5';
  return (
    <span className={`inline-flex items-center rounded-full font-semibold tracking-[-0.005em] ${sizing} ${style.className} ${className}`}>
      <Icon size={size === 'lg' ? 15 : 12} strokeWidth={2.6} fill={role === 'primary' ? 'currentColor' : 'none'} aria-hidden="true" />
      {short ? style.short : style.label}
    </span>
  );
}

export function roleLabel(role) {
  return ROLE_STYLES[role]?.label ?? 'Responder';
}

/** Who confirmed the ambulance, from this responder's point of view ("You" for your own report). */
export function ambulanceReporter(item, myId) {
  if (item.ambulance_reported_by_type === 'responder') {
    if (myId && item.ambulance_reported_by_id === myId) return 'You marked the ambulance as arrived.';
    const role = item.ambulance_reported_by_role === 'primary' ? 'primary responder' : 'backup responder';
    return `${item.ambulance_reported_by_name ?? 'Another responder'} (${role}) confirmed it is at the scene.`;
  }
  if (item.ambulance_reported_by_type === 'bystander') return 'The caller confirmed it is at the scene.';
  return 'Confirmed at the scene.';
}

/**
 * Big, unmissable ambulance state. When it hasn't arrived and you are responding, the banner
 * itself carries the "It's here" button, so there is one place to look and one place to tap.
 */
export function AmbulanceBanner({ item, myId, onReport, busy = false, className = '' }) {
  const arrived = item.ambulance_arrival_status === 'arrived';
  return (
    <div
      role="status"
      className={`flex items-center gap-3 rounded-2xl p-3.5 ${
        arrived ? 'bg-mint-500 text-white' : 'bg-sand-100 text-ink'
      } ${className}`}
    >
      <span
        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${
          arrived ? 'bg-white text-mint-700' : 'bg-white text-urgent-600'
        }`}
      >
        {arrived ? <Check size={24} strokeWidth={3} aria-hidden="true" /> : <Ambulance size={24} aria-hidden="true" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-display text-lg font-semibold leading-tight">{arrived ? 'Ambulance has arrived' : 'Ambulance not here yet'}</p>
        <p className={`text-sm font-medium ${arrived ? 'text-white/90' : 'text-ink-2'}`}>
          {arrived ? ambulanceReporter(item, myId) : 'Tap "It\'s here" when it reaches the scene.'}
        </p>
      </div>
      {!arrived && onReport && (
        <button type="button" onClick={() => onReport(item)} disabled={busy} className="btn btn-sm btn-dark shrink-0">
          {busy ? <Spinner size={16} /> : <Ambulance size={16} aria-hidden="true" />}
          It's here
        </button>
      )}
    </div>
  );
}
