import { useId } from 'react';
import { ExternalLink, Map as MapIcon, MessageSquareText, Navigation, ShieldCheck, UserRoundX, X } from 'lucide-react';
import MapView from '../../components/MapView.jsx';
import { Avatar, Sheet, Spinner } from '../../components/ui.jsx';
import { emergencyTypeIcon, emergencyTypeLabel, emergencyTypeTint } from '../../lib/emergencyTypes.js';
import { googleMapsDirectionsUrl } from '../../lib/geo.js';
import { formatRelative } from '../../lib/time.js';
import { DistanceEta, ScenePhoto } from './AlertCard.jsx';
import { AmbulanceBanner, RoleBadge } from './roles.jsx';

function handledText(item, myName) {
  if (item.handled_by_type === 'Bystander') return 'The caller said this emergency was handled.';
  if (item.handled_by_name && item.handled_by_name === myName) return 'You marked this emergency as handled.';
  const role = item.handled_by_type === 'Primary responder' ? 'primary responder' : 'backup responder';
  return `${item.handled_by_name ?? 'A responder'} (${role}) said this emergency was handled.`;
}

/** Everyone else responding to this emergency, so you know who you are working with. */
function Team({ item, myId }) {
  const others = (item.accepted_responders ?? []).filter((responder) => responder.id !== myId);
  if (!others.length) {
    return <p className="text-sm text-ink-3">No other responders yet.</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {others.map((responder) => (
        <li key={responder.id} className="flex items-center gap-2.5">
          <Avatar name={responder.name} size={32} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold leading-tight">{responder.name}</span>
            <span className="block truncate text-xs text-ink-3">
              {responder.role}
              {responder.eta_minutes ? ` · ~${responder.eta_minutes} min away` : ''}
            </span>
          </span>
          <RoleBadge role={responder.assignment_role} size="sm" short />
        </li>
      ))}
    </ul>
  );
}

/**
 * The emergency you are responding to: your role, where it is, the ambulance, who else is coming,
 * and what you can do. Light and spacious, with one dark button for the main action (Navigate).
 */
export default function MissionCard({ item, myId, myName, now, busyAction, onMap, onAmbulance, onHandled, onCannot }) {
  const TypeIcon = emergencyTypeIcon(item.emergency_type);
  const resolved = item.status === 'resolved';
  const role = item.responder_assignment_role === 'primary' ? 'primary' : 'secondary';
  const busy = Boolean(busyAction);

  return (
    <article aria-labelledby={`mission-${item.id}-title`} className="card overflow-hidden rounded-[2rem] p-2.5">
      {/* Hero: dark frosted glass, the one dark element on the page */}
      <div className="glass-dark relative overflow-hidden rounded-[1.6rem] p-5">
        <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-urgent-500/25 blur-3xl" />
        <div className="relative flex items-start justify-between gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-urgent-600">
            <TypeIcon size={22} aria-hidden="true" />
          </span>
          <div className="text-right">
            <p className="text-xs font-medium text-white/60">{resolved ? 'Status' : 'Minutes away'}</p>
            <p className="num-display text-5xl text-white">{resolved ? '✓' : item.eta_minutes}</p>
          </div>
        </div>
        <h3 id={`mission-${item.id}-title`} className="relative mt-4 text-2xl text-white">
          {emergencyTypeLabel(item.emergency_type)}
        </h3>
        <div className="relative mt-3 flex flex-wrap items-center justify-between gap-2">
          {resolved ? <span className="chip bg-white/15 text-white">Handled</span> : <RoleBadge role={role} size="lg" className={role === 'primary' ? 'bg-sand-200! text-ink! [&_svg]:text-ink!' : ''} />}
          <span className="text-xs font-medium text-white/60 tnum">
            {Number(item.distance_km).toFixed(1)} km · #{item.id} · {formatRelative(item.created_at, now)}
          </span>
        </div>
      </div>

      <div className="px-3 pb-3 pt-4">
        <div className="flex items-center gap-3.5">
          <ScenePhoto item={item} className="h-16 w-16 shrink-0 rounded-[1.1rem]" />
          <p className="text-sm text-ink-2">
            {resolved
              ? 'Thank you for responding.'
              : role === 'primary'
                ? 'You are closest. Head to the scene.'
                : 'Someone closer is leading. Stay ready to help.'}
          </p>
        </div>

        {item.description && (
          <p className="mt-4 flex items-start gap-2.5 rounded-2xl bg-subtle p-3.5 text-sm">
            <MessageSquareText size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-3" />
            <span className="min-w-0 font-medium text-ink-2">“{item.description}”</span>
          </p>
        )}

        {resolved ? (
          <p className="mt-4 flex items-center gap-2 rounded-2xl bg-mint-50 p-3.5 text-sm font-semibold" role="status">
            <ShieldCheck size={18} aria-hidden="true" className="shrink-0 text-mint-700" />
            {handledText(item, myName)} It will leave this page shortly.
          </p>
        ) : (
          <>
            <AmbulanceBanner
              item={item}
              myId={myId}
              onReport={onAmbulance}
              busy={busyAction === 'ambulance'}
              className="mt-4"
            />

            <section aria-label="Other responders" className="mt-4 rounded-[1.4rem] bg-subtle p-3.5">
              <p className="kicker mb-2">Responding with you</p>
              <Team item={item} myId={myId} />
            </section>

            <div className="mt-4 flex gap-2.5">
              <a
                href={googleMapsDirectionsUrl(item.latitude, item.longitude)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-dark btn-lg flex-1"
              >
                <Navigation size={20} aria-hidden="true" />
                Navigate
                <ExternalLink size={14} aria-hidden="true" />
                <span className="sr-only">(opens Google Maps in a new tab)</span>
              </a>
              <button type="button" onClick={() => onMap(item)} className="btn btn-light btn-lg px-4" aria-label="Show on map">
                <MapIcon size={20} aria-hidden="true" />
                <span className="hidden sm:inline">Map</span>
              </button>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={() => onHandled(item)} disabled={busy} className="btn btn-mint flex-1">
                {busyAction === 'handled' ? <Spinner size={18} /> : <ShieldCheck size={18} aria-hidden="true" />}
                Situation handled
              </button>
              <button
                type="button"
                onClick={() => onCannot(item)}
                disabled={busy}
                className="btn btn-ghost text-ink-3"
              >
                <UserRoundX size={17} aria-hidden="true" />
                I can't make it
              </button>
            </div>
          </>
        )}
      </div>
    </article>
  );
}

/** Map pop-up for a mission: the scene, you, and the route between you. */
export function MissionMapSheet({ item, myLocation, onClose }) {
  const titleId = useId();
  const markers = item
    ? [
        { id: item.id, kind: 'emergency', lat: item.latitude, lng: item.longitude, title: 'Emergency location', popup: 'Emergency location' },
        ...(myLocation ? [{ id: 'me', kind: 'self', lat: myLocation.latitude, lng: myLocation.longitude, title: 'You' }] : []),
      ]
    : [];
  return (
    <Sheet open={Boolean(item)} onClose={onClose} labelledBy={titleId} wide>
      {item && (
        <div>
          <div className="relative">
            <MapView
              height="min(66dvh, 32rem)"
              rounded="rounded-none"
              label="Map of the emergency and your location"
              markers={markers}
              route={Boolean(myLocation)}
              bottomInset={84}
            >
              <div className="pointer-events-none absolute inset-x-3 bottom-3 z-[650]">
                <a
                  href={googleMapsDirectionsUrl(item.latitude, item.longitude)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-dark btn-lg pointer-events-auto w-full shadow-float"
                >
                  <Navigation size={20} aria-hidden="true" />
                  Navigate in Google Maps
                  <ExternalLink size={14} aria-hidden="true" />
                </a>
              </div>
            </MapView>
            <button type="button" className="icon-btn icon-btn-float absolute left-3 top-3 z-[700] h-10 w-10" onClick={onClose} aria-label="Close map">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <div className="px-5 pb-5 pt-3">
            <h2 id={titleId} className="section-title">
              {emergencyTypeLabel(item.emergency_type)} · <span className="tnum">{Number(item.distance_km).toFixed(1)} km</span>
            </h2>
            <p className="text-sm text-ink-3 tnum">About {item.eta_minutes} min away</p>
          </div>
        </div>
      )}
    </Sheet>
  );
}
