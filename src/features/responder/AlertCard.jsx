import { useId, useState } from 'react';
import {
  Ambulance,
  BellRing,
  Check,
  Clock,
  ExternalLink,
  ImageOff,
  MapPin,
  MessageSquareText,
  Navigation,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Sheet, Spinner } from '../../components/ui.jsx';
import { emergencyTypeIcon, emergencyTypeLabel, emergencyTypeTint } from '../../lib/emergencyTypes.js';
import { googleMapsDirectionsUrl } from '../../lib/geo.js';
import { formatIST, formatRelative } from '../../lib/time.js';

const AMBULANCE_LABELS = {
  arrived: { text: 'Arrived', className: 'text-mint-700' },
  not_yet: { text: 'Not yet arrived', className: 'text-warn-700' },
};

export function ambulanceLabel(status) {
  return AMBULANCE_LABELS[status] ?? { text: 'Awaiting update from caller', className: 'text-ink-2' };
}

function stateChips(item) {
  if (item.status === 'resolved') return [{ label: 'Situation handled', className: 'chip-neutral' }];
  if (item.responder_status === 'rejected') return [{ label: 'Declined by you', className: 'chip-neutral' }];
  if (item.responder_status === 'accepted') {
    const chips = [{ label: 'Responding', className: 'chip-mint' }];
    if (item.responder_assignment_role === 'primary') chips.push({ label: 'Primary responder', className: 'chip-navy' });
    if (item.responder_assignment_role === 'secondary') chips.push({ label: 'Backup responder', className: 'chip-info' });
    return chips;
  }
  if (item.accepted_count > 0) return [{ label: 'Someone already accepted', className: 'chip-info' }];
  return [{ label: 'New alert', className: 'chip-urgent' }];
}

function PhotoViewer({ src, alt, open, onClose }) {
  return (
    <Sheet open={open} onClose={onClose} label={alt} wide>
      <div className="relative bg-navy-900">
        <img src={src} alt={alt} className="max-h-[80dvh] w-full object-contain" />
        <button type="button" className="icon-btn icon-btn-float absolute right-3 top-3" onClick={onClose} aria-label="Close photo" data-autofocus>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
    </Sheet>
  );
}

function ScenePhoto({ item, className = '' }) {
  const [state, setState] = useState('loading');
  const [viewing, setViewing] = useState(false);
  const alt = `Scene photo for alert #${item.id}`;

  if (state === 'error') {
    return (
      <div className={`flex flex-col items-center justify-center gap-1 bg-subtle text-center text-xs font-semibold text-ink-3 ${className}`}>
        <ImageOff size={20} aria-hidden="true" />
        Photo unavailable
      </div>
    );
  }
  return (
    <>
      <button type="button" onClick={() => setViewing(true)} className={`relative block overflow-hidden bg-subtle ${className}`} aria-label={`View ${alt.toLowerCase()} full size`}>
        {state === 'loading' && (
          <span className="absolute inset-0 flex items-center justify-center text-ink-3">
            <Spinner size={20} label="Loading photo" />
          </span>
        )}
        <img
          src={item.photo_url}
          alt={alt}
          loading="lazy"
          onLoad={() => setState('ready')}
          onError={() => setState('error')}
          className={`h-full w-full object-cover ${state === 'ready' ? '' : 'opacity-0'}`}
        />
      </button>
      <PhotoViewer src={item.photo_url} alt={alt} open={viewing} onClose={() => setViewing(false)} />
    </>
  );
}

function Stat({ icon: Icon, label, value, note }) {
  return (
    <div className="rounded-2xl bg-subtle p-3">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-3">
        <Icon size={14} aria-hidden="true" />
        {label}
      </p>
      <p className="mt-0.5 text-xl font-extrabold tnum">{value}</p>
      {note && <p className="text-[0.75rem] leading-tight text-ink-3">{note}</p>}
    </div>
  );
}

/** Big, unmissable ambulance state so a responder knows at a glance whether 108 is on scene. */
function AmbulanceBanner({ status, className = '' }) {
  const arrived = status === 'arrived';
  return (
    <div
      role="status"
      className={`flex items-center gap-3 rounded-2xl p-3.5 ${arrived ? 'bg-mint-500 text-white' : 'bg-warn-50 text-warn-700'} ${className}`}
    >
      <span
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
          arrived ? 'bg-white text-mint-700' : 'bg-warn-200 text-warn-700'
        }`}
      >
        <Ambulance size={22} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-lg font-extrabold leading-tight">{arrived ? 'Ambulance has arrived' : 'Ambulance not here yet'}</p>
        <p className={`text-sm font-medium ${arrived ? 'text-white/90' : 'text-ink-2'}`}>
          {arrived ? 'The caller confirmed it is at the scene.' : 'The caller will update this when it arrives.'}
        </p>
      </div>
    </div>
  );
}

export default function AlertCard({ item, online, busyAction, now, onAccept, onDecline, onHandled }) {
  const resolved = item.status === 'resolved';
  const TypeIcon = emergencyTypeIcon(item.emergency_type);
  const chips = stateChips(item);
  const othersAccepted = item.accepted_count > 0;
  const acceptLabel = othersAccepted && item.responder_status !== 'accepted' ? 'Accept as secondary' : 'Accept';
  const who = `${item.handled_by_type || 'Someone'}${item.handled_by_name ? ` (${item.handled_by_name})` : ''}`;
  const busy = Boolean(busyAction);

  return (
    <article aria-labelledby={`alert-${item.id}-title`} className={`card overflow-hidden ${resolved ? 'opacity-75' : ''}`}>
      <div className="flex gap-3.5 p-4">
        <ScenePhoto item={item} className="h-[5.5rem] w-[5.5rem] shrink-0 rounded-2xl" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {chips.map((chip) => (
              <span key={chip.label} className={`chip ${chip.className}`}>
                {chip.label}
              </span>
            ))}
          </div>
          <h3 id={`alert-${item.id}-title`} className="mt-1.5 flex items-center gap-1.5 text-base">
            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${emergencyTypeTint(item.emergency_type)}`}>
              <TypeIcon size={14} aria-hidden="true" />
            </span>
            <span className="truncate">{emergencyTypeLabel(item.emergency_type)}</span>
            <span className="text-ink-3 tnum">#{item.id}</span>
          </h3>
          <p className="mt-0.5 text-xs text-ink-3 tnum">
            Reported {formatIST(item.created_at)} · {formatRelative(item.created_at, now)}
          </p>
        </div>
      </div>

      <div className="px-4">
        <AmbulanceBanner status={item.ambulance_arrival_status} />
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-2.5 px-4">
        <Stat icon={MapPin} label="Distance" value={`${Number(item.distance_km).toFixed(1)} km`} />
        <Stat icon={Clock} label="Travel time" value={`~${item.eta_minutes} min`} />
      </div>

      {item.description && (
        <p className="mx-4 mt-2.5 flex items-start gap-2.5 rounded-2xl bg-subtle p-3.5 text-sm">
          <MessageSquareText size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-3" />
          <span className="min-w-0 font-semibold">{item.description}</span>
        </p>
      )}

      {resolved && (
        <p className="mx-4 mt-4 rounded-2xl bg-subtle p-3.5 text-sm font-bold" role="status">
          <ShieldCheck size={17} aria-hidden="true" className="mr-1.5 inline align-[-3px] text-mint-700" />
          {who} said this emergency was handled. It will leave this page shortly.
        </p>
      )}

      {!resolved && item.responder_status === 'accepted' && (
        <div className="mx-4 mt-4 rounded-2xl bg-mint-50 p-3.5 text-sm text-ink-2">
          {item.responder_assignment_role === 'primary' ? (
            <p>
              <strong className="text-ink">You are the primary responder.</strong> You are closest. Head to the scene.
            </p>
          ) : (
            <p>
              <strong className="text-ink">You are a backup responder.</strong> Stay ready. Someone closer is on the way.
            </p>
          )}
          {item.accepted_count > 1 && <p className="mt-1 font-semibold tnum">{item.accepted_count} responders have accepted.</p>}
        </div>
      )}

      {!resolved && (
        <div className="flex gap-2.5 p-4">
          {item.responder_status === 'accepted' ? (
            <>
              <a
                href={googleMapsDirectionsUrl(item.latitude, item.longitude)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-dark flex-1"
              >
                <Navigation size={18} aria-hidden="true" />
                Navigate
                <ExternalLink size={14} aria-hidden="true" />
                <span className="sr-only">(opens Google Maps in a new tab)</span>
              </a>
              <button type="button" className="btn btn-soft" onClick={() => onHandled(item)} disabled={busy}>
                {busyAction === 'handled' ? <Spinner size={18} /> : <ShieldCheck size={18} aria-hidden="true" />}
                Situation handled
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-dark flex-1"
                onClick={() => onAccept(item)}
                disabled={!online || busy}
                aria-describedby={!online ? `alert-${item.id}-offline` : undefined}
              >
                {busyAction === 'accept' ? <Spinner size={18} /> : <Check size={18} aria-hidden="true" />}
                {acceptLabel}
              </button>
              {item.responder_status === 'incoming' && (
                <button type="button" className="btn btn-light" onClick={() => onDecline(item)} disabled={busy}>
                  {busyAction === 'decline' ? <Spinner size={18} /> : <X size={18} aria-hidden="true" />}
                  Decline
                </button>
              )}
            </>
          )}
        </div>
      )}
      {!online && !resolved && item.responder_status !== 'accepted' && (
        <p id={`alert-${item.id}-offline`} className="-mt-2 px-4 pb-4 text-xs font-semibold text-ink-3">
          Go online to accept alerts.
        </p>
      )}
    </article>
  );
}

/** Pop-up shown when a new nearby emergency arrives, like a ride request. */
export function NewAlertSheet({ item, now, busyAction, onAccept, onDecline, onClose }) {
  const titleId = useId();
  const open = Boolean(item);
  const TypeIcon = item ? emergencyTypeIcon(item.emergency_type) : BellRing;
  return (
    <Sheet open={open} onClose={onClose} labelledBy={titleId}>
      {item && (
        <div className="p-5 sm:p-6">
          <p className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-urgent-700">
            <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
              <span className="absolute inset-0 animate-ping-slow rounded-full bg-urgent-500" />
              <span className="relative h-2.5 w-2.5 rounded-full bg-urgent-600" />
            </span>
            New emergency nearby
          </p>
          <h2 id={titleId} className="mt-2 flex items-center gap-2 text-2xl">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${emergencyTypeTint(item.emergency_type)}`}>
              <TypeIcon size={20} aria-hidden="true" />
            </span>
            {emergencyTypeLabel(item.emergency_type)} <span className="text-ink-3 tnum">#{item.id}</span>
          </h2>
          <p className="mt-1 text-sm text-ink-3 tnum">Reported {formatRelative(item.created_at, now)}</p>

          <ScenePhoto item={item} className="mt-4 aspect-[16/10] w-full rounded-2xl" />

          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <Stat icon={MapPin} label="Distance" value={`${Number(item.distance_km).toFixed(1)} km`} />
            <Stat icon={Clock} label="Travel time" value={`~${item.eta_minutes} min`} />
          </div>
          <AmbulanceBanner status={item.ambulance_arrival_status} className="mt-2.5" />
          {item.description && (
            <p className="mt-3 rounded-2xl bg-subtle p-3.5 text-sm">
              <span className="text-ink-3">Caller's note: </span>
              <strong>{item.description}</strong>
            </p>
          )}

          <div className="mt-5 flex flex-col gap-2.5">
            <button type="button" className="btn btn-dark btn-lg" onClick={() => onAccept(item)} disabled={Boolean(busyAction)}>
              {busyAction === 'accept' ? <Spinner size={20} /> : <Check size={20} aria-hidden="true" />}
              Accept and respond
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <button type="button" className="btn btn-light" onClick={() => onDecline(item)} disabled={Boolean(busyAction)}>
                Decline
              </button>
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Decide later
              </button>
            </div>
          </div>
        </div>
      )}
    </Sheet>
  );
}
