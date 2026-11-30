import { useCallback, useEffect, useRef, useState } from 'react';
import { Ambulance, BadgeCheck, Check, Clock, Home, Map as MapIcon, ShieldCheck, Users, WifiOff, X } from 'lucide-react';
import { HelpIconButton } from '../../components/Help.jsx';
import MapView from '../../components/MapView.jsx';
import { Avatar, Call108Pill, ConfirmSheet, initialsOf, LiveAnnouncer, Notice, Sheet } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { emergencyTypeIcon, emergencyTypeLabel, emergencyTypeTint } from '../../lib/emergencyTypes.js';
import { formatCoord, hasCoords } from '../../lib/geo.js';
import { useEmergencySocket, useSocketConnected } from '../../lib/socket.js';
import { formatIST, parseServerTime } from '../../lib/time.js';
import FirstAidGuidance from './FirstAidGuidance.jsx';
import RadarStage from './RadarStage.jsx';

const POLL_MS = 3000;
const EXPANSION_SECONDS = 30;

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/** Written for the bystander, who sees "You" for their own actions. */
export function handledSentence(type, name) {
  if (type === 'Bystander') return 'You said this emergency was handled.';
  const who = type === 'Secondary responder' ? 'backup responder' : type === 'Primary responder' ? 'primary responder' : null;
  if (name) return `${name}${who ? ` (${who})` : ''} said this emergency was handled.`;
  return `${who ? `The ${who}` : 'Someone'} said this emergency was handled.`;
}

/** Who confirmed the ambulance, from the bystander's point of view. */
function ambulanceSentence(emergency) {
  if (emergency.ambulance_reported_by_type === 'bystander') return 'You confirmed the ambulance is here';
  if (emergency.ambulance_reported_by_type === 'responder') {
    const role = emergency.ambulance_reported_by_role === 'primary' ? 'primary responder' : 'backup responder';
    return `${emergency.ambulance_reported_by_name ?? 'A responder'} (${role}) confirmed the ambulance is here`;
  }
  return 'The ambulance is here';
}

function DetailRow({ label, children }) {
  return (
    <div className="flex justify-between gap-4 py-3">
      <dt className="text-ink-3">{label}</dt>
      <dd className="text-right font-bold">{children}</dd>
    </div>
  );
}

const ROUND_TONES = {
  dark: 'bg-navy-800 text-white shadow-float hover:bg-navy-900',
  light: 'bg-surface text-navy-800 shadow-card ring-1 ring-line-strong hover:bg-subtle',
  mint: 'bg-mint-400 text-navy-900 shadow-card hover:bg-mint-500',
  done: 'bg-mint-100 text-mint-800',
};

function RoundAction({ label, icon: Icon, tone = 'light', onClick, disabled = false }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="group flex w-20 flex-col items-center gap-1.5 disabled:cursor-default">
      <span
        className={`flex h-14 w-14 items-center justify-center rounded-full transition group-active:scale-95 ${ROUND_TONES[tone]}`}
      >
        <Icon size={24} aria-hidden="true" />
      </span>
      <span className="text-center text-xs font-extrabold leading-tight text-ink-2">{label}</span>
    </button>
  );
}

export default function LiveStatus({ initialEmergency, headingRef, onExit }) {
  const id = initialEmergency.id;
  const [emergency, setEmergency] = useState(initialEmergency);
  const [loadState, setLoadState] = useState('ok'); // ok | offline | gone
  const [clockOffset, setClockOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [resolvedNotice, setResolvedNotice] = useState(null);
  const [confirm, setConfirm] = useState(null); // ambulance | handled | leave
  const [mapOpen, setMapOpen] = useState(false);
  const [withdrawn, setWithdrawn] = useState(false);
  const withdrawnTimer = useRef(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(null);
  const connected = useSocketConnected();
  const inFlight = useRef(false);
  const pending = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlight.current) {
      pending.current = true;
      return;
    }
    inFlight.current = true;
    try {
      const { emergency: latest } = await api(`/api/emergencies/${id}`);
      const serverMs = parseServerTime(latest.server_time);
      if (serverMs !== null) setClockOffset(serverMs - Date.now());
      setEmergency(latest);
      setLoadState('ok');
    } catch (error) {
      setLoadState(error.status === 404 ? 'gone' : 'offline');
    } finally {
      inFlight.current = false;
      if (pending.current) {
        pending.current = false;
        refresh();
      }
    }
  }, [id]);

  const gone = loadState === 'gone';

  useEffect(() => () => clearTimeout(withdrawnTimer.current), []);

  // Poll every 3 s in addition to the socket, so updates arrive even if websockets are blocked.
  useEffect(() => {
    if (gone) return undefined;
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [refresh, gone]);

  useEmergencySocket({
    joinEvent: 'joinEmergency',
    leaveEvent: 'leaveEmergency',
    id,
    enabled: !gone,
    onUpdate: (payload) => {
      if (Number(payload?.emergencyId) !== id) return;
      if (payload.reason === 'resolved') setResolvedNotice({ type: payload.handled_by_type, name: payload.handled_by_name });
      if (payload.reason === 'rejected' && payload.withdrawn) {
        // A responder who had accepted can't make it after all: say so, plainly, for a little while.
        setWithdrawn(true);
        clearTimeout(withdrawnTimer.current);
        withdrawnTimer.current = setTimeout(() => setWithdrawn(false), 20000);
      }
      if (payload.reason === 'expired') {
        setLoadState('gone');
        return;
      }
      refresh();
    },
  });

  const isResolved = emergency.status === 'resolved';
  const acceptedCount = emergency.accepted_count ?? emergency.accepted_responder_ids?.length ?? 0;
  const hasPrimary = Boolean(emergency.assigned_responder_id);
  const accepted = hasPrimary || acceptedCount > 0;
  const radius = Number(emergency.search_radius_km ?? 1);
  const counting = !accepted && !isResolved && radius < 2;

  useEffect(() => {
    if (!counting) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [counting]);

  const createdMs = parseServerTime(emergency.created_at);
  const secondsLeft =
    createdMs === null ? 0 : Math.max(0, EXPANSION_SECONDS - Math.floor((now + clockOffset - createdMs) / 1000));

  const matched = emergency.matched_responder_count ?? 0;
  const primaryName = emergency.primary_responder_name ?? emergency.primary_responder?.name;
  const primaryRole = emergency.primary_responder_role ?? emergency.primary_responder?.role;
  const eta = emergency.primary_responder_eta_minutes;
  const backups = Math.max(0, acceptedCount - (hasPrimary ? 1 : 0));
  const handledType = emergency.handled_by_type ?? resolvedNotice?.type;
  const handledName = emergency.handled_by_name ?? resolvedNotice?.name;
  const ambulanceArrived = emergency.ambulance_arrival_status === 'arrived';
  const TypeIcon = emergencyTypeIcon(emergency.emergency_type);

  const phase = isResolved ? 'resolved' : accepted ? 'accepted' : 'searching';
  const areaKm = radius >= 2 ? 2 : 1;

  let headline;
  let subline;
  if (isResolved) {
    headline = 'Situation handled';
    subline = handledSentence(handledType, handledName);
  } else if (accepted) {
    headline = `${primaryName ?? 'A responder'} is on the way`;
    subline = [primaryRole, eta ? `about ${eta} min away` : null].filter(Boolean).join(' · ') || 'Help is coming';
  } else if (radius >= 2) {
    headline = 'Searching wider';
    subline =
      matched > 0
        ? `${plural(matched, 'verified responder', 'verified responders')} alerted within 2 km. Waiting for someone to accept.`
        : "No one is very close yet. We'll keep looking. Stay with the person and keep 108 on the line.";
  } else {
    headline = 'Alerting help near you';
    subline =
      matched > 0
        ? `${plural(matched, 'verified responder', 'verified responders')} alerted within 1 km`
        : 'Reaching verified responders within 1 km';
  }
  const searchSentence = `${headline}. ${subline}`;

  let announcement;
  if (isResolved) announcement = handledSentence(handledType, handledName);
  else if (hasPrimary)
    announcement = `Primary responder selected: ${primaryName ?? 'a responder'}${primaryRole ? `, ${primaryRole}` : ''}. About ${eta ?? '?'} minutes away.`;
  else announcement = searchSentence;
  if (ambulanceArrived) announcement += ` ${ambulanceSentence(emergency)}.`;
  if (withdrawn) announcement += " A responder can't make it.";

  async function runAction(path, body) {
    setBusy(true);
    setActionError(null);
    try {
      const { emergency: updated } = await api(path, { method: 'PATCH', body });
      setEmergency(updated);
    } catch (error) {
      if (error.status === 409 && error.data?.emergency) setEmergency(error.data.emergency);
      else setActionError(error.message);
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  function requestExit() {
    if (isResolved || gone) onExit();
    else setConfirm('leave');
  }

  if (gone) {
    return (
      <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
        <span className="flex h-20 w-20 items-center justify-center rounded-full bg-navy-50 text-navy-700">
          <Clock size={34} aria-hidden="true" />
        </span>
        <h1 ref={headingRef} tabIndex={-1} className="mt-5 text-2xl outline-none">
          This alert has ended
        </h1>
        <p className="mt-2 text-ink-3">Alerts close automatically after a while. If someone still needs help, call 108 or send a new alert.</p>
        <div className="mt-7 flex w-full flex-col gap-2.5">
          <a href="tel:108" className="btn btn-urgent btn-lg">
            Call 108
          </a>
          <button type="button" className="btn btn-soft btn-lg" onClick={onExit}>
            <Home size={20} aria-hidden="true" />
            Return home
          </button>
        </div>
      </main>
    );
  }

  const markers = [
    { id: 'scene', kind: 'emergency', lat: emergency.latitude, lng: emergency.longitude, title: 'Emergency location', popup: 'Emergency location' },
  ];
  const primaryOnMap = hasPrimary && hasCoords(emergency.primary_responder_latitude, emergency.primary_responder_longitude);
  if (primaryOnMap) {
    markers.push({
      id: 'primary',
      kind: 'responder',
      lat: emergency.primary_responder_latitude,
      lng: emergency.primary_responder_longitude,
      label: initialsOf(primaryName),
      title: `Primary responder: ${primaryName ?? ''}`,
      popup: `${primaryName ?? 'Primary responder'}${eta ? ` · about ${eta} min away` : ''}`,
    });
  }

  const live = connected && loadState === 'ok';

  return (
    <div className="min-h-dvh">
      <LiveAnnouncer message={announcement} />

      <header className="sticky top-0 z-[1050] bg-white/60 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-2 sm:px-4">
          <button type="button" className="icon-btn" onClick={requestExit} aria-label="Return home">
            <Home size={22} aria-hidden="true" />
          </button>
          <span className="chip chip-neutral">
            <span className={`h-2 w-2 rounded-full ${live ? 'bg-mint-500' : 'bg-warn-700'}`} aria-hidden="true" />
            <span className="tnum">Alert #{id}</span>
            <span className="font-semibold text-ink-3">{live ? 'Live' : 'Reconnecting…'}</span>
          </span>
          <span className="ml-auto flex items-center gap-1">
            <HelpIconButton />
            <Call108Pill />
          </span>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-6xl px-4 pb-10 pt-1 sm:px-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start lg:gap-14">
        {/* The hero: the search itself, then the few things a bystander can do */}
        <div className="lg:sticky lg:top-20">
          {loadState === 'offline' && (
            <Notice tone="warn" icon={WifiOff} className="mb-3">
              Connection lost. We'll keep retrying. Your alert is still active. Keep 108 on the line.
            </Notice>
          )}
          {withdrawn && !isResolved && (
            <Notice tone="warn" className="mb-3">
              {accepted
                ? "A responder can't make it, but another is still on the way."
                : "A responder who accepted can't make it. We're alerting others. Stay with the person and keep 108 on the line."}
            </Notice>
          )}

          <section aria-labelledby="live-status-title" className="pt-1 text-center">
            <RadarStage
              phase={phase}
              radiusKm={radius}
              secondsLeft={secondsLeft}
              expansionSeconds={EXPANSION_SECONDS}
              matched={matched}
              scene={{ lat: emergency.latitude, lng: emergency.longitude }}
              primary={
                primaryOnMap
                  ? { lat: emergency.primary_responder_latitude, lng: emergency.primary_responder_longitude, name: primaryName }
                  : hasPrimary
                    ? { name: primaryName }
                    : null
              }
            />
            <div className="mt-3">
              <h1 id="live-status-title" ref={headingRef} tabIndex={-1} className="text-2xl outline-none sm:text-3xl">
                {headline}
              </h1>
              <p className="mx-auto mt-1 max-w-sm text-sm font-medium text-ink-2">{subline}</p>

              <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                {phase === 'searching' && radius < 2 && (
                  <span className="chip chip-neutral px-3 py-1 text-sm">
                    {secondsLeft > 0 ? (
                      <>
                        Searching wider in <span className="tnum font-extrabold">{secondsLeft}s</span>
                      </>
                    ) : (
                      'Searching wider…'
                    )}
                  </span>
                )}
                {phase === 'accepted' && backups > 0 && (
                  <span className="chip chip-neutral px-3 py-1 text-sm tnum">
                    <Users size={14} aria-hidden="true" />
                    {plural(backups, 'backup', 'backups')} also coming
                  </span>
                )}
                {ambulanceArrived && (
                  <span className="chip chip-mint whitespace-normal px-3 py-1.5 text-left text-sm" role="status">
                    <Ambulance size={15} aria-hidden="true" className="shrink-0" />
                    {ambulanceSentence(emergency)}
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* Quick actions as round buttons, like a phone dialer */}
          <div className="mt-5 flex items-start justify-center gap-7">
            <RoundAction label="View map" onClick={() => setMapOpen(true)} tone="dark" icon={MapIcon} />
            {isResolved ? (
              <RoundAction label="Home" onClick={onExit} tone="light" icon={Home} />
            ) : (
              <>
                <RoundAction
                  label={ambulanceArrived ? 'Ambulance here' : 'Ambulance here?'}
                  onClick={() => setConfirm('ambulance')}
                  tone={ambulanceArrived ? 'done' : 'light'}
                  icon={ambulanceArrived ? Check : Ambulance}
                  disabled={ambulanceArrived}
                />
                <RoundAction label="All handled" onClick={() => setConfirm('handled')} tone="mint" icon={ShieldCheck} />
              </>
            )}
          </div>
          {actionError && (
            <Notice tone="error" className="mt-4">
              {actionError}
            </Notice>
          )}
        </div>

        <div className="mt-6 lg:mt-0">
          <FirstAidGuidance emergencyId={id} emergencyType={emergency.emergency_type} description={emergency.description} />
        </div>
      </main>

      {/* The map is a pop-up, not another page: close it and you are right back here */}
      <Sheet open={mapOpen} onClose={() => setMapOpen(false)} labelledBy="map-sheet-title" wide>
        <div className="relative">
          <MapView
            height="min(62dvh, 30rem)"
            rounded="rounded-none"
            label="Map of the emergency and the responder"
            markers={markers}
            route={primaryOnMap}
            circle={!accepted && !isResolved ? { lat: emergency.latitude, lng: emergency.longitude, radiusKm: radius } : null}
            controlsTop={12}
            bottomInset={84}
          >
            <div className="pointer-events-none absolute inset-x-3 bottom-3 z-[650]">
              <div className="pointer-events-auto flex items-center gap-3 rounded-full bg-surface/95 p-2 pr-5 shadow-float backdrop-blur">
                {hasPrimary ? (
                  <>
                    <Avatar name={primaryName ?? 'Responder'} size={44} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-extrabold leading-tight">{primaryName ?? 'Responder'}</p>
                      <p className="truncate text-xs font-semibold text-ink-3">{primaryRole ?? 'On the way'}</p>
                    </div>
                    <p className="text-right text-lg font-extrabold leading-none tnum">
                      {eta ? `~${eta} min` : '—'}
                    </p>
                  </>
                ) : (
                  <>
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-urgent-600 text-white">
                      <BadgeCheck size={22} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-extrabold leading-tight">{isResolved ? 'Situation handled' : 'Your location'}</p>
                      <p className="truncate text-xs font-semibold text-ink-3">
                        {isResolved ? 'This alert is closed' : `Searching within ${areaKm} km`}
                      </p>
                    </div>
                  </>
                )}
              </div>
            </div>
          </MapView>
          <button
            type="button"
            className="icon-btn icon-btn-float absolute left-3 top-3 z-[700] h-10 w-10"
            onClick={() => setMapOpen(false)}
            aria-label="Close map"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="px-5 pb-6 pt-4">
          <h2 id="map-sheet-title" className="section-title flex items-center gap-2.5">
            <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${emergencyTypeTint(emergency.emergency_type)}`}>
              <TypeIcon size={19} aria-hidden="true" />
            </span>
            Alert details
          </h2>
          <dl className="mt-2 divide-y divide-line text-sm">
            <DetailRow label="Alert ID">
              <span className="tnum">#{id}</span>
            </DetailRow>
            <DetailRow label="Sent">
              <span className="tnum">{formatIST(emergency.created_at)}</span>
            </DetailRow>
            <DetailRow label="Emergency">{emergencyTypeLabel(emergency.emergency_type)}</DetailRow>
            <DetailRow label="Search radius">
              <span className="tnum">{radius >= 2 ? '2 km (widened)' : '1 km'}</span>
            </DetailRow>
            <DetailRow label="Location">
              <span className="tnum">
                {hasCoords(emergency.latitude, emergency.longitude)
                  ? `${formatCoord(emergency.latitude)}, ${formatCoord(emergency.longitude)}`
                  : 'Unknown'}
              </span>
            </DetailRow>
            {emergency.description && <DetailRow label="Your note">{emergency.description}</DetailRow>}
          </dl>
        </div>
      </Sheet>

      <ConfirmSheet
        open={confirm === 'ambulance'}
        icon={Ambulance}
        title="Has the ambulance arrived?"
        confirmLabel="Yes, it's here"
        busy={busy}
        onConfirm={() => runAction(`/api/emergencies/${id}/ambulance-status`, { ambulance_arrived: true })}
        onCancel={() => setConfirm(null)}
      >
        <p>Only confirm when the ambulance is physically at the scene. Responders will be told, and this can't be undone.</p>
      </ConfirmSheet>

      <ConfirmSheet
        open={confirm === 'handled'}
        icon={ShieldCheck}
        tone="mint"
        title="Mark the situation as handled?"
        confirmLabel="Yes, it's handled"
        busy={busy}
        onConfirm={() => runAction(`/api/emergencies/${id}/handled`, { actor: 'bystander' })}
        onCancel={() => setConfirm(null)}
      >
        <p>Responders will be told that help is no longer needed. This can't be undone.</p>
      </ConfirmSheet>

      <ConfirmSheet
        open={confirm === 'leave'}
        icon={Home}
        tone="warn"
        title="Leave this screen?"
        confirmLabel="Leave"
        onConfirm={() => {
          setConfirm(null);
          onExit();
        }}
        onCancel={() => setConfirm(null)}
      >
        <p>Your alert stays active for responders, but you won't see updates or first-aid steps here anymore.</p>
      </ConfirmSheet>
    </div>
  );
}
