import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Ambulance,
  BadgeCheck,
  Check,
  ChevronDown,
  Clock,
  Home,
  Radar,
  ShieldCheck,
  Users,
  WifiOff,
} from 'lucide-react';
import { HelpIconButton } from '../../components/Help.jsx';
import MapView from '../../components/MapView.jsx';
import { Avatar, Call108Pill, ConfirmSheet, initialsOf, LiveAnnouncer, Notice } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { emergencyTypeIcon, emergencyTypeLabel, emergencyTypeTint } from '../../lib/emergencyTypes.js';
import { formatCoord, hasCoords } from '../../lib/geo.js';
import { useEmergencySocket, useSocketConnected } from '../../lib/socket.js';
import { formatIST, parseServerTime } from '../../lib/time.js';
import FirstAidGuidance from './FirstAidGuidance.jsx';

const POLL_MS = 3000;
const EXPANSION_SECONDS = 30;

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

export function handledSentence(type, name) {
  return `${type || 'Someone'}${name ? ` (${name})` : ''} said this emergency was handled.`;
}

function Tracker({ stage }) {
  const steps = ['Alert sent', 'Responder assigned', 'Handled'];
  return (
    <ol className="mt-5 flex items-start" aria-label="Progress">
      {steps.map((label, index) => {
        const done = index < stage || (index === stage && stage === 2);
        const current = index === stage && stage !== 2;
        return (
          <li key={label} className="flex flex-1 flex-col items-center text-center" aria-current={current ? 'step' : undefined}>
            <div className="flex w-full items-center">
              <span className={`h-0.5 flex-1 ${index === 0 ? 'opacity-0' : index <= stage ? 'bg-mint-500' : 'bg-line'}`} aria-hidden="true" />
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                  done ? 'bg-mint-500 text-white' : current ? 'bg-navy-800 text-white ring-4 ring-navy-100' : 'bg-line text-ink-3'
                }`}
              >
                {done ? <Check size={15} strokeWidth={3} aria-hidden="true" /> : index + 1}
              </span>
              <span className={`h-0.5 flex-1 ${index === steps.length - 1 ? 'opacity-0' : index < stage ? 'bg-mint-500' : 'bg-line'}`} aria-hidden="true" />
            </div>
            <span className={`mt-1.5 text-xs font-bold ${done || current ? 'text-ink' : 'text-ink-3'}`}>
              {label}
              <span className="sr-only">{done ? ' (done)' : current ? ' (current)' : ''}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function DetailRow({ label, children }) {
  return (
    <div className="flex justify-between gap-4 py-3">
      <dt className="text-ink-3">{label}</dt>
      <dd className="text-right font-bold">{children}</dd>
    </div>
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

  const searchSentence =
    matched > 0
      ? `${plural(matched, 'verified responder', 'verified responders')} alerted within ${radius >= 2 ? '2' : '1'} km`
      : `Searching for verified responders within ${radius >= 2 ? '2' : '1'} km`;

  let announcement;
  if (isResolved) announcement = handledSentence(handledType, handledName);
  else if (hasPrimary)
    announcement = `Primary responder selected: ${primaryName ?? 'a responder'}${primaryRole ? `, ${primaryRole}` : ''}. About ${eta ?? '?'} minutes away.`;
  else announcement = `${emergency.status}. ${searchSentence}.`;
  if (ambulanceArrived) announcement += ' Ambulance arrived.';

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

  const stage = isResolved ? 2 : accepted ? 1 : 0;
  const live = connected && loadState === 'ok';

  return (
    <div className="min-h-dvh">
      <LiveAnnouncer message={announcement} />

      <header className="sticky top-0 z-[1050] bg-bg">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-2 px-2 sm:px-4">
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

      <main id="main" className="mx-auto max-w-5xl px-4 pb-12 pt-1">
        {loadState === 'offline' && (
          <Notice tone="warn" icon={WifiOff} className="mb-4">
            Connection lost. We'll keep retrying. Your alert is still active. Keep 108 on the line.
          </Notice>
        )}

        <div className="grid gap-4 lg:grid-cols-2 lg:items-start lg:gap-5">
          {/* Left / first on phones: who is coming, then what to do right now */}
          <div className="space-y-4">
            {/* Status */}
            <section aria-labelledby="live-status-title" className="card p-5">
              <div className="flex items-center gap-3.5">
                <span
                  className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                    isResolved ? 'bg-navy-50 text-navy-700' : accepted ? 'bg-mint-50 text-mint-700' : 'bg-navy-50 text-navy-800'
                  }`}
                >
                  {isResolved ? (
                    <ShieldCheck size={24} aria-hidden="true" />
                  ) : accepted ? (
                    <BadgeCheck size={24} aria-hidden="true" />
                  ) : (
                    <Radar size={24} aria-hidden="true" className="animate-pulse" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="kicker">{isResolved ? 'Closed' : accepted ? 'Help is coming' : 'Finding help'}</p>
                  <h1 id="live-status-title" ref={headingRef} tabIndex={-1} className="text-xl outline-none">
                    {isResolved ? 'Situation handled' : emergency.status}
                  </h1>
                </div>
              </div>

              <Tracker stage={stage} />

              {stage === 0 && (
                <div className="mt-5 space-y-3">
                  <p className="flex items-center gap-2.5 text-sm">
                    <Users size={19} aria-hidden="true" className="shrink-0 text-navy-700" />
                    {matched > 0 ? (
                      <span>
                        <strong className="tnum">{plural(matched, 'verified responder', 'verified responders')}</strong> alerted
                        within <span className="tnum">{radius >= 2 ? 2 : 1} km</span>
                      </span>
                    ) : (
                      <span>{searchSentence}…</span>
                    )}
                  </p>
                  {radius < 2 ? (
                    <div className="rounded-2xl bg-subtle p-3.5">
                      <p className="flex items-center justify-between text-sm font-bold">
                        <span>{secondsLeft > 0 ? 'Expanding to 2 km in' : 'Expanding to 2 km…'}</span>
                        {secondsLeft > 0 && <span className="text-lg tnum">{secondsLeft}s</span>}
                      </p>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-navy-100" aria-hidden="true">
                        <div
                          className="h-full rounded-full bg-navy-800 transition-[width] duration-1000 ease-linear"
                          style={{ width: `${(secondsLeft / EXPANSION_SECONDS) * 100}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <p className="rounded-2xl bg-subtle p-3.5 text-sm text-ink-2">
                      {matched === 0
                        ? "No verified responder is close by yet. We'll keep looking. Stay with the person and keep 108 on the line."
                        : 'Waiting for a responder to accept. Stay with the person.'}
                    </p>
                  )}
                </div>
              )}

              {stage === 1 && (
                <div className="mt-5">
                  <div className="flex items-center gap-3 rounded-2xl bg-subtle p-3.5">
                    <Avatar name={primaryName ?? 'Responder'} size={52} />
                    <div className="min-w-0 flex-1">
                      <span className="chip chip-mint">Primary responder</span>
                      <p className="mt-1 truncate text-lg font-extrabold">{primaryName ?? 'Responder'}</p>
                      {primaryRole && <p className="text-sm text-ink-3">{primaryRole}</p>}
                    </div>
                    <div className="text-right">
                      <p className="text-2xl font-extrabold tnum">{eta ? `~${eta} min` : '—'}</p>
                      <p className="text-xs font-semibold text-ink-3">away</p>
                    </div>
                  </div>
                  {backups > 0 && (
                    <p className="mt-3 flex items-center gap-2 px-1 text-sm text-ink-3 tnum">
                      <Users size={15} aria-hidden="true" />
                      {plural(backups, 'backup responder', 'backup responders')} also coming
                    </p>
                  )}
                </div>
              )}

              {stage === 2 && (
                <div className="mt-5 rounded-2xl bg-mint-50 p-4">
                  <p className="font-extrabold">{handledSentence(handledType, handledName)}</p>
                  <p className="mt-0.5 text-sm text-ink-2">Responders were notified. Thank you for helping.</p>
                </div>
              )}
            </section>

            <FirstAidGuidance emergencyId={id} emergencyType={emergency.emergency_type} description={emergency.description} />
          </div>

          {/* Right / below on phones: map, updates for responders, details */}
          <div className="space-y-4">
            <section aria-label="Map" className="card overflow-hidden">
              <MapView
                height={260}
                rounded="rounded-none"
                label="Map of the emergency and the responder"
                markers={markers}
                route={primaryOnMap}
                circle={!accepted && !isResolved ? { lat: emergency.latitude, lng: emergency.longitude, radiusKm: radius } : null}
                overlay={
                  primaryOnMap && eta ? (
                    <span className="chip chip-navy px-3 py-1.5 text-sm shadow-float">
                      <span className="tnum">Responder ~{eta} min away</span>
                    </span>
                  ) : null
                }
              />
            </section>

            {/* Quick actions */}
            {!isResolved && (
              <section aria-labelledby="actions-title" className="card p-5">
                <h2 id="actions-title" className="section-title">
                  Update responders
                </h2>
                {actionError && (
                  <Notice tone="error" className="mt-3">
                    {actionError}
                  </Notice>
                )}
                <div className="mt-3 grid grid-cols-2 gap-3">
                  {ambulanceArrived ? (
                    <div className="flex flex-col rounded-2xl bg-mint-50 p-4" role="status">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-mint-500 text-white">
                        <Ambulance size={20} aria-hidden="true" />
                      </span>
                      <span className="mt-3 text-sm font-extrabold">Ambulance arrived — responders updated.</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirm('ambulance')}
                      className="flex flex-col rounded-2xl bg-subtle p-4 text-left transition hover:bg-navy-50 active:scale-[0.98]"
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-navy-800 text-white">
                        <Ambulance size={20} aria-hidden="true" />
                      </span>
                      <span className="mt-3 font-extrabold">Ambulance arrived</span>
                      <span className="text-xs font-medium text-ink-3">Only when it's physically here</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setConfirm('handled')}
                    className="flex flex-col rounded-2xl bg-subtle p-4 text-left transition hover:bg-navy-50 active:scale-[0.98]"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-mint-400 text-navy-900">
                      <ShieldCheck size={20} aria-hidden="true" />
                    </span>
                    <span className="mt-3 font-extrabold">Situation handled</span>
                    <span className="text-xs font-medium text-ink-3">Help no longer needed</span>
                  </button>
                </div>
              </section>
            )}

            {/* Details: collapsed until the bystander asks for them */}
            <details className="card group p-5">
              <summary className="flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${emergencyTypeTint(emergency.emergency_type)}`}>
                  <TypeIcon size={20} aria-hidden="true" />
                </span>
                <span className="flex-1">
                  <h2 className="section-title">Alert details</h2>
                  <span className="text-xs font-semibold text-ink-3">Tap to view what you sent</span>
                </span>
                <ChevronDown size={20} aria-hidden="true" className="text-ink-3 transition-transform group-open:rotate-180" />
              </summary>
              <dl className="mt-2 divide-y divide-line text-sm">
                <DetailRow label="Alert ID">
                  <span className="tnum">#{id}</span>
                </DetailRow>
                <DetailRow label="Sent">
                  <span className="tnum">{formatIST(emergency.created_at)}</span>
                </DetailRow>
                <DetailRow label="Emergency">{emergencyTypeLabel(emergency.emergency_type)}</DetailRow>
                <DetailRow label="Search radius">
                  <span className="tnum">{radius >= 2 ? '2 km (expanded)' : '1 km'}</span>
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
            </details>

            <button type="button" className="btn btn-light btn-lg btn-block" onClick={requestExit}>
              <Home size={20} aria-hidden="true" />
              Return home
            </button>
          </div>
        </div>
      </main>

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
