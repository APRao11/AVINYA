import { useId, useState } from 'react';
import { Ambulance, BellRing, Check, Clock, ImageOff, MapPin, MessageSquareText, X } from 'lucide-react';
import { Sheet, Spinner } from '../../components/ui.jsx';
import { emergencyTypeIcon, emergencyTypeLabel, emergencyTypeTint } from '../../lib/emergencyTypes.js';
import { formatRelative } from '../../lib/time.js';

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

/** Scene photo that opens full size when tapped. */
export function ScenePhoto({ item, className = '' }) {
  const [state, setState] = useState('loading');
  const [viewing, setViewing] = useState(false);
  const alt = `Scene photo for alert #${item.id}`;

  if (state === 'error') {
    return (
      <div className={`flex flex-col items-center justify-center gap-1 bg-subtle text-center text-xs font-semibold text-ink-3 ${className}`}>
        <ImageOff size={20} aria-hidden="true" />
        No photo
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

/** "0.4 km · ~2 min": the two numbers a responder decides on. */
export function DistanceEta({ item, className = '' }) {
  return (
    <p className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 font-semibold tnum ${className}`}>
      <span className="inline-flex items-center gap-1">
        <MapPin size={16} aria-hidden="true" className="text-ink-3" />
        {Number(item.distance_km).toFixed(1)} km
      </span>
      <span className="inline-flex items-center gap-1">
        <Clock size={16} aria-hidden="true" className="text-ink-3" />~{item.eta_minutes} min
      </span>
    </p>
  );
}

export function AmbulanceChip({ status }) {
  if (status !== 'arrived') return null;
  return (
    <span className="chip chip-mint" role="status">
      <Ambulance size={13} aria-hidden="true" />
      Ambulance arrived
    </span>
  );
}

/** An alert waiting for your decision (or one you declined), as a tall white card. */
export default function AlertCard({ item, online, busyAction, now, onAccept, onDecline }) {
  const TypeIcon = emergencyTypeIcon(item.emergency_type);
  const declined = item.responder_status === 'rejected';
  const othersAccepted = item.accepted_count > 0;
  const busy = Boolean(busyAction);
  const acceptLabel = declined ? (othersAccepted ? 'Accept as backup' : 'Accept anyway') : othersAccepted ? 'Accept as backup' : 'Accept';

  return (
    <article
      aria-labelledby={`alert-${item.id}-title`}
      className={`card flex h-full flex-col rounded-[1.9rem] p-4 transition hover:shadow-float sm:p-5 ${declined ? 'opacity-75' : ''}`}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="tile text-urgent-600">
          <TypeIcon size={20} aria-hidden="true" />
        </span>
        <span className="pt-1 text-right text-sm font-medium text-ink-2 tnum">{formatRelative(item.created_at, now)}</span>
      </div>

      <h3 id={`alert-${item.id}-title`} className="mt-4 text-xl leading-tight">
        {emergencyTypeLabel(item.emergency_type)}
      </h3>
      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-3 tnum">
        #{item.id}
        {declined ? (
          <span className="chip chip-neutral">Declined</span>
        ) : othersAccepted ? (
          <span className="chip chip-info">Primary assigned · backup welcome</span>
        ) : (
          <span className="chip bg-urgent-50 text-urgent-700">Needs a responder</span>
        )}
        <AmbulanceChip status={item.ambulance_arrival_status} />
      </p>

      <div className="mt-4 flex gap-3">
        <ScenePhoto item={item} className="h-24 w-28 shrink-0 rounded-[1.2rem]" />
        <div className="flex min-w-0 flex-col justify-center gap-2">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-sand-100 px-3 py-1.5 text-sm font-semibold text-ink tnum">
            <MapPin size={14} aria-hidden="true" />
            {Number(item.distance_km).toFixed(1)} km
          </span>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1.5 text-sm font-semibold text-ink tnum">
            <Clock size={14} aria-hidden="true" />~{item.eta_minutes} min
          </span>
        </div>
      </div>

      {item.description && (
        <p className="mt-3 flex items-start gap-2 text-sm text-ink-2">
          <MessageSquareText size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-3" />
          <span className="line-clamp-2 min-w-0">{item.description}</span>
        </p>
      )}

      <div className="mt-auto flex gap-2 pt-5">
        <button
          type="button"
          className={`btn flex-1 ${declined ? 'btn-soft' : 'btn-dark'}`}
          onClick={() => onAccept(item)}
          disabled={!online || busy}
        >
          {busyAction === 'accept' ? <Spinner size={18} /> : <Check size={18} aria-hidden="true" />}
          {acceptLabel}
        </button>
        {!declined && (
          <button type="button" className="btn btn-soft px-4" onClick={() => onDecline(item)} disabled={busy} aria-label="Decline">
            {busyAction === 'decline' ? <Spinner size={18} /> : <X size={18} aria-hidden="true" />}
          </button>
        )}
      </div>
      {!online && <p className="mt-2 text-xs font-semibold text-ink-3">Go online to accept alerts.</p>}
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
        <div className="p-3">
          <div className="glass-dark relative overflow-hidden rounded-[1.9rem] p-5">
            <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-urgent-500/30 blur-3xl" />
            <p className="relative flex items-center gap-2 text-sm text-white/75">
              <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                <span className="absolute inset-0 animate-ping-slow rounded-full bg-urgent-500" />
                <span className="relative h-2.5 w-2.5 rounded-full bg-urgent-500" />
              </span>
              {item.accepted_count > 0 ? 'Primary responder assigned · backup welcome' : 'New emergency nearby'}
            </p>
            <div className="relative mt-5 flex items-start justify-between gap-3">
              <span className="flex h-14 w-14 items-center justify-center rounded-[1.15rem] bg-white text-urgent-600">
                <TypeIcon size={24} aria-hidden="true" />
              </span>
              <p className="text-right">
                <span className="block text-xs text-white/60">Away</span>
                <span className="num-display text-5xl">
                  {Number(item.distance_km).toFixed(1)}
                  <span className="ml-1 text-lg text-white/60">km</span>
                </span>
              </p>
            </div>
            <h2 id={titleId} className="relative mt-5 text-[1.75rem] font-medium leading-[1.05] tracking-[-0.035em] text-white">
              {emergencyTypeLabel(item.emergency_type)}
            </h2>
            <p className="relative mt-1.5 text-sm text-white/65 tnum">
              ~{item.eta_minutes} min · #{item.id} · reported {formatRelative(item.created_at, now)}
            </p>
            <div className="relative mt-3">
              <AmbulanceChip status={item.ambulance_arrival_status} />
            </div>
          </div>

          <div className="flex gap-3 px-2 pt-4">
            <ScenePhoto item={item} className="h-24 w-28 shrink-0 rounded-[1.2rem]" />
            <p className="self-center text-sm text-ink-2">
              {item.description ? (
                <>
                  <span className="block text-xs text-ink-3">Caller's note</span>“{item.description}”
                </>
              ) : (
                'Tap the photo to see the scene.'
              )}
            </p>
          </div>

          <div className="flex flex-col gap-2.5 px-2 pb-2 pt-5">
            <button type="button" className="btn btn-dark btn-lg" onClick={() => onAccept(item)} disabled={Boolean(busyAction)}>
              {busyAction === 'accept' ? <Spinner size={20} /> : <Check size={20} aria-hidden="true" />}
              {item.accepted_count > 0 ? 'Accept as backup' : 'Accept and respond'}
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <button type="button" className="btn btn-soft" onClick={() => onDecline(item)} disabled={Boolean(busyAction)}>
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
