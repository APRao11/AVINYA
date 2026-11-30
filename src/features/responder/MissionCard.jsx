import { useId } from 'react';
import { ExternalLink, Map as MapIcon, MessageSquareText, Navigation, ShieldCheck, Star, UserRoundX, X } from 'lucide-react';
import MapView from '../../components/MapView.jsx';
import { GlassCard } from '../../components/studio.jsx';
import { Avatar, initialsOf, Sheet, Spinner } from '../../components/ui.jsx';
import { emergencyTypeIcon, emergencyTypeLabel } from '../../lib/emergencyTypes.js';
import { googleMapsDirectionsUrl } from '../../lib/geo.js';
import { formatRelative } from '../../lib/time.js';
import { ScenePhoto } from './AlertCard.jsx';
import { AmbulanceBanner, RoleBadge } from './roles.jsx';

function handledText(item, myName) {
  if (item.handled_by_type === 'Bystander') return 'The caller said this emergency was handled.';
  if (item.handled_by_name && item.handled_by_name === myName) return 'You marked this emergency as handled.';
  const role = item.handled_by_type === 'Primary responder' ? 'primary responder' : 'backup responder';
  return `${item.handled_by_name ?? 'A responder'} (${role}) said this emergency was handled.`;
}

/** Overlapping initials of everyone responding, for the glass card footer. */
function TeamDiscs({ item }) {
  const team = item.accepted_responders ?? [];
  return (
    <span className="flex items-center">
      {team.slice(0, 4).map((responder, index) => (
        <span
          key={responder.id}
          style={{ zIndex: 10 - index }}
          className={`-ml-2.5 flex h-10 w-10 items-center justify-center rounded-full text-xs font-semibold ring-2 ring-[#2a2a2e] first:ml-0 ${
            responder.assignment_role === 'primary' ? 'bg-sand-200 text-ink' : 'bg-sky-200 text-ink'
          }`}
          title={responder.name}
        >
          {initialsOf(responder.name)}
        </span>
      ))}
      {team.length > 4 && <span className="ml-2 text-xs text-white/70 tnum">+{team.length - 4}</span>}
    </span>
  );
}

/** The hero for an emergency you are responding to: tilted dark glass, the big number is minutes away. */
export function MissionGlass({ item, now, className = '' }) {
  const TypeIcon = emergencyTypeIcon(item.emergency_type);
  const resolved = item.status === 'resolved';
  const primary = item.responder_assignment_role === 'primary';
  return (
    <GlassCard
      className={className}
      icon={TypeIcon}
      metaLabel={resolved ? 'Status' : 'Minutes'}
      metaValue={resolved ? '✓' : item.eta_minutes}
      title={emergencyTypeLabel(item.emergency_type)}
      subtitle={`${Number(item.distance_km).toFixed(1)} km · #${item.id} · ${formatRelative(item.created_at, now)}`}
      footerLabel="Responding"
      footer={<TeamDiscs item={item} />}
      corner={
        resolved ? (
          <span className="chip bg-white/15 text-white">Handled</span>
        ) : (
          <span
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
              primary ? 'bg-sand-200 text-ink' : 'bg-sky-200 text-ink'
            }`}
          >
            {primary && <Star size={12} fill="currentColor" aria-hidden="true" />}
            {primary ? 'Primary' : 'Backup'}
          </span>
        )
      }
    />
  );
}

/**
 * What you can do on an emergency you accepted: the ambulance, who's with you, and the actions.
 * White and calm; the dark glass hero above carries the summary.
 */
export default function MissionCard({ item, myId, myName, now, busyAction, onMap, onAmbulance, onHandled, onCannot }) {
  const resolved = item.status === 'resolved';
  const role = item.responder_assignment_role === 'primary' ? 'primary' : 'secondary';
  const busy = Boolean(busyAction);
  const others = (item.accepted_responders ?? []).filter((responder) => responder.id !== myId);

  return (
    <article aria-labelledby={`mission-${item.id}-title`} className="card rounded-[2.25rem] p-3 sm:p-4">
      <div className="flex items-center gap-3 p-1">
        <ScenePhoto item={item} className="h-16 w-16 shrink-0 rounded-[1.2rem]" />
        <div className="min-w-0 flex-1">
          <h3 id={`mission-${item.id}-title`} className="text-xl font-medium tracking-[-0.03em]">
            {emergencyTypeLabel(item.emergency_type)}
          </h3>
          <p className="text-sm text-ink-3 tnum">
            {resolved
              ? 'Thank you for responding.'
              : role === 'primary'
                ? 'You are closest. Head to the scene.'
                : 'Someone closer is leading. Stay ready to help.'}
          </p>
        </div>
        {!resolved && <RoleBadge role={role} size="lg" className="hidden sm:inline-flex" />}
        <span className="hidden text-xs text-ink-3 tnum md:inline">{formatRelative(item.created_at, now)}</span>
      </div>

      {item.description && (
        <p className="mx-1 mt-3 flex items-start gap-2.5 rounded-[1.3rem] bg-subtle p-3.5 text-sm">
          <MessageSquareText size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-3" />
          <span className="min-w-0 text-ink-2">“{item.description}”</span>
        </p>
      )}

      {resolved ? (
        <p className="m-1 mt-3 flex items-center gap-2 rounded-[1.3rem] bg-mint-50 p-3.5 text-sm font-medium" role="status">
          <ShieldCheck size={18} aria-hidden="true" className="shrink-0 text-mint-700" />
          {handledText(item, myName)} It will leave this page shortly.
        </p>
      ) : (
        <>
          <AmbulanceBanner item={item} myId={myId} onReport={onAmbulance} busy={busyAction === 'ambulance'} className="mx-1 mt-3 rounded-[1.4rem]" />

          <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <section aria-label="Other responders" className="mx-1 rounded-[1.4rem] bg-subtle p-3.5">
              <p className="kicker mb-2.5">Responding with you</p>
              {others.length === 0 ? (
                <p className="text-sm text-ink-3">No other responders yet.</p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {others.map((responder) => (
                    <li key={responder.id} className="flex items-center gap-2.5">
                      <Avatar name={responder.name} size={34} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium leading-tight">{responder.name}</span>
                        <span className="block truncate text-xs text-ink-3">
                          {responder.role}
                          {responder.eta_minutes ? ` · ~${responder.eta_minutes} min away` : ''}
                        </span>
                      </span>
                      <RoleBadge role={responder.assignment_role} size="sm" short />
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <div className="mx-1 flex gap-2.5 sm:flex-col">
              <a
                href={googleMapsDirectionsUrl(item.latitude, item.longitude)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-dark btn-lg flex-1"
              >
                <Navigation size={19} aria-hidden="true" />
                Navigate
                <ExternalLink size={13} aria-hidden="true" />
                <span className="sr-only">(opens Google Maps in a new tab)</span>
              </a>
              <button type="button" onClick={() => onMap(item)} className="btn btn-light btn-lg flex-1" aria-label="Show on map">
                <MapIcon size={19} aria-hidden="true" />
                Map
              </button>
            </div>
          </div>

          <div className="mx-1 mt-3 flex flex-wrap items-center gap-2.5">
            <button type="button" onClick={() => onHandled(item)} disabled={busy} className="btn btn-sand flex-1">
              {busyAction === 'handled' ? <Spinner size={18} /> : <ShieldCheck size={18} aria-hidden="true" />}
              Situation handled
            </button>
            <button type="button" onClick={() => onCannot(item)} disabled={busy} className="btn btn-ghost text-ink-3">
              <UserRoundX size={17} aria-hidden="true" />
              I can't make it
            </button>
          </div>
        </>
      )}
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
        <div className="p-2.5">
          <div className="relative overflow-hidden rounded-[1.6rem]">
            <MapView
              height="min(66dvh, 32rem)"
              rounded="rounded-[1.6rem]"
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
            <button type="button" className="icon-btn icon-btn-float absolute left-3 top-3 z-[700]" onClick={onClose} aria-label="Close map">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <div className="flex items-end justify-between gap-4 px-3 pb-3 pt-4">
            <h2 id={titleId} className="text-2xl font-medium tracking-[-0.03em]">
              {emergencyTypeLabel(item.emergency_type)}
            </h2>
            <p className="num-display text-4xl">
              {Number(item.distance_km).toFixed(1)}
              <span className="ml-1 text-base font-normal tracking-normal text-ink-3">km</span>
            </p>
          </div>
        </div>
      )}
    </Sheet>
  );
}
