import { useId, useState } from 'react';
import {
  Ambulance,
  Check,
  Clock,
  ExternalLink,
  Map as MapIcon,
  MessageSquareText,
  Navigation,
  ShieldCheck,
  UserRoundX,
  Users,
  X,
} from 'lucide-react';
import MapView from '../../components/MapView.jsx';
import { KeyButton } from '../../components/studio.jsx';
import { Avatar, initialsOf, Sheet } from '../../components/ui.jsx';
import { emergencyTypeIcon, emergencyTypeLabel } from '../../lib/emergencyTypes.js';
import { googleMapsDirectionsUrl } from '../../lib/geo.js';
import { formatRelative } from '../../lib/time.js';
import { ScenePhoto } from './AlertCard.jsx';
import { ambulanceReporter, RoleBadge } from './roles.jsx';

function handledText(item, myName) {
  if (item.handled_by_type === 'Bystander') return 'The caller said this emergency was handled.';
  if (item.handled_by_name && item.handled_by_name === myName) return 'You marked this emergency as handled.';
  const role = item.handled_by_type === 'Primary responder' ? 'primary responder' : 'backup responder';
  return `${item.handled_by_name ?? 'A responder'} (${role}) said this emergency was handled.`;
}

/** Overlapping initials of everyone responding. */
function TeamDiscs({ item }) {
  const team = item.accepted_responders ?? [];
  return (
    <span className="flex items-center" aria-label={`${team.length} responding`}>
      {team.slice(0, 4).map((responder, index) => (
        <span
          key={responder.id}
          style={{ zIndex: 10 - index }}
          className={`-ml-2.5 flex h-10 w-10 items-center justify-center rounded-full text-xs font-semibold text-ink ring-2 ring-[#2a2a2e] first:ml-0 ${
            responder.assignment_role === 'primary' ? 'bg-sand-200' : 'bg-sky-200'
          }`}
          title={responder.name}
          aria-hidden="true"
        >
          {initialsOf(responder.name)}
        </span>
      ))}
      {team.length > 4 && <span className="ml-2 text-xs text-white/70 tnum">+{team.length - 4}</span>}
    </span>
  );
}

/** The essentials of an emergency you are responding to, on straight dark glass. */
export function MissionGlass({ item, now }) {
  const TypeIcon = emergencyTypeIcon(item.emergency_type);
  return (
    <article aria-labelledby={`mission-${item.id}-title`} className="glass-dark relative w-full max-w-[22rem] overflow-hidden rounded-[2rem] p-4">
      <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-52 w-52 rounded-full bg-urgent-500/20 blur-3xl" />
      <div className="relative flex items-center gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[1rem] bg-white text-urgent-600">
          <TypeIcon size={22} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 id={`mission-${item.id}-title`} className="truncate text-xl font-medium tracking-[-0.03em] text-white">
            {emergencyTypeLabel(item.emergency_type)}
          </h3>
          <p className="flex items-center gap-1 text-xs text-white/60 tnum">
            <Clock size={12} aria-hidden="true" />
            {formatRelative(item.created_at, now)} · #{item.id}
          </p>
        </div>
      </div>

      <ScenePhoto item={item} className="relative mt-4 h-36 w-full rounded-[1.4rem]" />

      <div className="relative mt-4 flex items-end justify-between gap-3">
        <p>
          <span className="num-display text-5xl text-white">{Number(item.distance_km).toFixed(1)}</span>
          <span className="ml-1 text-base text-white/60">km</span>
          <span className="block text-xs text-white/60 tnum">~{item.eta_minutes} min away</span>
        </p>
        <TeamDiscs item={item} />
      </div>

      {item.description && (
        <p className="relative mt-3 flex items-start gap-2 text-sm text-white/75">
          <MessageSquareText size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span className="line-clamp-1">{item.description}</span>
        </p>
      )}

      <a
        href={googleMapsDirectionsUrl(item.latitude, item.longitude)}
        target="_blank"
        rel="noopener noreferrer"
        className="btn btn-lg relative mt-4 w-full bg-white text-ink hover:bg-sand-100"
      >
        <Navigation size={19} aria-hidden="true" />
        Navigate
        <ExternalLink size={13} aria-hidden="true" />
        <span className="sr-only">(opens Google Maps in a new tab)</span>
      </a>
    </article>
  );
}

/** Everyone else responding, and the caller's full note. Only opened when asked for. */
function TeamSheet({ item, myId, open, onClose }) {
  const titleId = useId();
  const others = (item.accepted_responders ?? []).filter((responder) => responder.id !== myId);
  return (
    <Sheet open={open} onClose={onClose} labelledBy={titleId}>
      <div className="px-6 pb-6 pt-6">
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-3xl font-medium leading-[1.02] tracking-[-0.045em]">
            Who's
            <br />
            coming
          </h2>
          <button type="button" className="icon-btn icon-btn-float" onClick={onClose} aria-label="Close">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <ul className="mt-5 space-y-2.5">
          {others.map((responder) => (
            <li key={responder.id} className="flex items-center gap-3 rounded-[1.4rem] bg-subtle p-3">
              <Avatar name={responder.name} size={42} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium leading-tight">{responder.name}</span>
                <span className="block truncate text-xs text-ink-3">
                  {responder.role}
                  {responder.eta_minutes ? ` · ~${responder.eta_minutes} min away` : ''}
                </span>
              </span>
              <RoleBadge role={responder.assignment_role} size="sm" short />
            </li>
          ))}
        </ul>
        {item.description && (
          <p className="mt-4 rounded-[1.4rem] bg-sand-50 p-3.5 text-sm text-ink-2">
            <span className="block text-xs text-ink-3">Caller's note</span>“{item.description}”
          </p>
        )}
      </div>
    </Sheet>
  );
}

/**
 * An emergency you accepted: the glass details card, your role, and a few square buttons.
 * Kept short on purpose; the rest lives behind "Who's coming" and "Map".
 */
export default function MissionPanel({ item, myId, myName, now, busyAction, onMap, onAmbulance, onHandled, onCannot }) {
  const [teamOpen, setTeamOpen] = useState(false);
  const resolved = item.status === 'resolved';
  const role = item.responder_assignment_role === 'primary' ? 'primary' : 'secondary';
  const arrived = item.ambulance_arrival_status === 'arrived';
  const others = (item.accepted_responders ?? []).filter((responder) => responder.id !== myId);

  if (resolved) {
    return (
      <p className="flex items-center gap-3 rounded-[1.6rem] bg-mint-50/90 p-3.5 text-sm font-medium backdrop-blur-md" role="status">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[0.9rem] bg-white text-mint-700">
          <ShieldCheck size={19} aria-hidden="true" />
        </span>
        <span>
          {emergencyTypeLabel(item.emergency_type)}: {handledText(item, myName)}
        </span>
      </p>
    );
  }

  return (
    <div className="@container">
    <div className="flex flex-col gap-5 @xl:flex-row @xl:items-start">
      <MissionGlass item={item} now={now} />

      <div className="flex-1 space-y-5">
        <div className="card rounded-[1.9rem] p-4">
          <RoleBadge role={role} size="lg" />
          <p className="mt-3 text-sm text-ink-2">
            {role === 'primary' ? 'You are closest. Head to the scene.' : 'Someone closer is leading. Stay ready to help.'}
          </p>
          {arrived && (
            <p className="mt-3 flex items-start gap-2 text-sm text-mint-800" role="status">
              <Check size={16} strokeWidth={3} aria-hidden="true" className="mt-0.5 shrink-0" />
              <span>
                <span className="font-medium">Ambulance arrived.</span> {ambulanceReporter(item, myId)}
              </span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-4">
          <KeyButton
            icon={arrived ? Check : Ambulance}
            label={arrived ? 'Ambulance here' : 'Ambulance arrived'}
            onClick={() => onAmbulance(item)}
            tone={arrived ? 'done' : 'red'}
            disabled={arrived}
            busy={busyAction === 'ambulance'}
          />
          <KeyButton icon={ShieldCheck} label="Situation handled" onClick={() => onHandled(item)} tone="sand" busy={busyAction === 'handled'} />
          {others.length > 0 && <KeyButton icon={Users} label="Who's coming" onClick={() => setTeamOpen(true)} />}
          <KeyButton icon={MapIcon} label="Map" onClick={() => onMap(item)} />
          <KeyButton icon={UserRoundX} label="I can't make it" onClick={() => onCannot(item)} busy={busyAction === 'cannot'} />
        </div>
      </div>

      <TeamSheet item={item} myId={myId} open={teamOpen} onClose={() => setTeamOpen(false)} />
    </div>
    </div>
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
