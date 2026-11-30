import { useCallback, useEffect, useRef, useState } from 'react';
import { Ambulance, Check, Clock, FileText, Home, Map as MapIcon, Phone, Radio, Send, ShieldCheck, WifiOff, X } from 'lucide-react';
import { HelpIconButton } from '../../components/Help.jsx';
import MapView from '../../components/MapView.jsx';
import { IconTile, KeyButton, StackTitle, TimelineRow, Tray } from '../../components/studio.jsx';
import { Avatar, Call108Pill, ConfirmSheet, initialsOf, LiveAnnouncer, Notice, Sheet } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { emergencyTypeIcon, emergencyTypeLabel } from '../../lib/emergencyTypes.js';
import { formatCoord, hasCoords } from '../../lib/geo.js';
import { useEmergencySocket, useSocketConnected } from '../../lib/socket.js';
import { formatIST, formatISTTime, parseServerTime } from '../../lib/time.js';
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

/** "9:03 PM" -> { time: '9:03', period: 'PM' } for the big timeline numbers. */
function timeParts(value) {
  const text = formatISTTime(value);
  const [time = '–', period = ''] = text.split(' ');
  return { time, period };
}

function DetailRow({ label, children }) {
  return (
    <div className="flex justify-between gap-4 py-3">
      <dt className="text-ink-3">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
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
  const [mapOpen, setMapOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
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
  let titleLines;
  let subline;
  if (isResolved) {
    headline = 'Situation handled';
    titleLines = ['Situation', 'handled'];
    subline = handledSentence(handledType, handledName);
  } else if (accepted) {
    headline = `${primaryName ?? 'A responder'} is on the way`;
    titleLines = ['Help is', 'on the way'];
    subline = `${primaryName ?? 'A responder'}${primaryRole ? `, ${primaryRole}` : ''}${backups > 0 ? ` · ${plural(backups, 'backup', 'backups')} also coming` : ''}`;
  } else if (radius >= 2) {
    headline = 'Searching wider';
    titleLines = ['Searching', 'wider'];
    subline =
      matched > 0
        ? `${plural(matched, 'verified responder', 'verified responders')} alerted within 2 km. Waiting for someone to accept.`
        : "No one is very close yet. We'll keep looking. Stay with the person and keep 108 on the line.";
  } else {
    headline = 'Alerting help near you';
    titleLines = ['Alerting', 'help near you'];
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
      <main id="main" className="mx-auto flex min-h-dvh max-w-5xl flex-col items-center justify-center gap-10 px-6 py-10 md:flex-row md:justify-between">
        <div>
          <IconTile icon={Clock} tone="ink" size="lg" />
          <StackTitle lines={['This alert', 'has ended']} as="h1" headingRef={headingRef} size="xl" className="mt-6" />
          <p className="mt-4 max-w-sm text-ink-2">Alerts close automatically after a while. If someone still needs help, call 108 or send a new alert.</p>
        </div>
        <div className="flex gap-5">
          <KeyButton icon={Phone} label="Call 108" href="tel:108" tone="red" />
          <KeyButton icon={Home} label="Return home" onClick={onExit} tone="dark" />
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

  // The big number on the left and on the glass card
  let stat;
  if (isResolved) stat = { value: acceptedCount, label: acceptedCount === 1 ? 'responder came to help' : 'responders came to help' };
  else if (accepted) stat = { value: eta ?? '–', unit: 'min', label: `until ${primaryName ?? 'your responder'} arrives` };
  else if (radius < 2 && secondsLeft > 0) stat = { value: secondsLeft, unit: 's', label: 'until we search 2 km wide' };
  else stat = { value: matched, label: `${matched === 1 ? 'responder' : 'responders'} alerted within ${areaKm} km` };


  // Timeline: what has happened so far, in order
  const timeline = [
    {
      key: 'sent',
      at: emergency.created_at,
      label: 'Sent',
      body: (
        <div className="flex items-center gap-3">
          <IconTile icon={Send} tone="red" />
          <div className="min-w-0">
            <p className="font-medium leading-tight">Alert sent</p>
            <p className="truncate text-xs text-ink-3">{emergencyTypeLabel(emergency.emergency_type)}</p>
          </div>
        </div>
      ),
    },
    ...(emergency.accepted_responders ?? []).map((responder) => ({
      key: `r${responder.id}`,
      at: responder.accepted_at,
      label: responder.assignment_role === 'primary' ? 'Leading' : 'Backup',
      body: (
        <div className="flex items-center gap-3">
          <Avatar name={responder.name} size={42} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium leading-tight">{responder.name}</p>
            <p className="truncate text-xs text-ink-3">
              {responder.role}
              {responder.eta_minutes ? ` · ~${responder.eta_minutes} min` : ''}
            </p>
          </div>
          <span className={`chip ${responder.assignment_role === 'primary' ? 'chip-sand' : 'chip-info'}`}>
            {responder.assignment_role === 'primary' ? 'Primary' : 'Backup'}
          </span>
        </div>
      ),
    })),
    ...(ambulanceArrived
      ? [
          {
            key: 'ambulance',
            at: emergency.ambulance_reported_at,
            label: 'Arrived',
            body: (
              <div className="flex items-center gap-3">
                <IconTile icon={Ambulance} tone="mint" />
                <p className="min-w-0 text-sm font-medium leading-snug">{ambulanceSentence(emergency)}</p>
              </div>
            ),
          },
        ]
      : []),
    ...(isResolved
      ? [
          {
            key: 'resolved',
            at: emergency.resolved_at,
            label: 'Closed',
            body: (
              <div className="flex items-center gap-3">
                <IconTile icon={ShieldCheck} tone="mint" />
                <p className="min-w-0 text-sm font-medium leading-snug">{handledSentence(handledType, handledName)}</p>
              </div>
            ),
          },
        ]
      : []),
  ].sort((a, b) => (parseServerTime(a.at) ?? 0) - (parseServerTime(b.at) ?? 0));

  return (
    <div className="min-h-dvh">
      <LiveAnnouncer message={announcement} />

      <header className="glass sticky top-0 z-[1050] lg:bg-transparent lg:backdrop-blur-none">
        <div className="mx-auto flex h-[4.5rem] max-w-7xl items-center gap-2.5 px-4 sm:px-6">
          <button type="button" className="icon-btn icon-btn-float" onClick={requestExit} aria-label="Return home">
            <Home size={20} aria-hidden="true" />
          </button>
          <span className="chip chip-float">
            <span className={`h-2 w-2 rounded-full ${live ? 'animate-beacon bg-mint-500' : 'bg-warn-700'}`} aria-hidden="true" />
            <span className="tnum">Alert #{id}</span>
            <span className="font-medium text-ink-3">{live ? 'Live' : 'Reconnecting…'}</span>
          </span>
          <span className="ml-auto flex items-center gap-2">
            <HelpIconButton className="icon-btn-float" />
            <Call108Pill />
          </span>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-7xl px-4 pb-16 pt-2 sm:px-6">
        {(loadState === 'offline' || (withdrawn && !isResolved) || actionError) && (
          <div className="mb-6 space-y-3 lg:max-w-2xl">
            {loadState === 'offline' && (
              <Notice tone="warn" icon={WifiOff}>
                Connection lost. We'll keep retrying. Your alert is still active. Keep 108 on the line.
              </Notice>
            )}
            {withdrawn && !isResolved && (
              <Notice tone="warn">
                {accepted
                  ? "A responder can't make it, but another is still on the way."
                  : "A responder who accepted can't make it. We're alerting others. Stay with the person and keep 108 on the line."}
              </Notice>
            )}
            {actionError && <Notice tone="error">{actionError}</Notice>}
          </div>
        )}

        <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_25rem]">
          <div className="min-w-0">
            <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,21rem)]">
              <div>
                {/* Status: one strong card that stands apart from the page */}
                <section
                  aria-labelledby="live-status-title"
                  className={`relative overflow-hidden rounded-[2.25rem] p-6 sm:p-7 ${isResolved ? 'bg-mint-500 text-white shadow-float' : 'glass-dark'}`}
                >
                  {!isResolved && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full blur-3xl ${accepted ? 'bg-sky-200/30' : 'bg-urgent-500/30'}`}
                    />
                  )}
                  <div className="relative flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 rounded-full bg-white/12 px-3 py-1.5 text-xs font-medium">
                      <span
                        className={`h-2 w-2 rounded-full ${isResolved ? 'bg-white' : accepted ? 'animate-beacon bg-mint-400' : 'animate-beacon bg-urgent-500'}`}
                        aria-hidden="true"
                      />
                      {isResolved ? 'Closed' : accepted ? 'Help is coming' : 'Finding help'}
                    </span>
                    <span className="flex items-center gap-1.5 text-xs text-white/70">
                      <TypeIcon size={14} aria-hidden="true" />
                      {emergencyTypeLabel(emergency.emergency_type)}
                    </span>
                  </div>

                  <h1
                    id="live-status-title"
                    ref={headingRef}
                    tabIndex={-1}
                    className="relative mt-6 text-[2.25rem] font-medium leading-[1] tracking-[-0.045em] text-white outline-none sm:text-5xl"
                  >
                    {titleLines.map((line) => (
                      <span key={line} className="block">
                        {line}
                      </span>
                    ))}
                  </h1>
                  <p className="relative mt-3 max-w-sm text-sm text-white/70">{subline}</p>

                  <div className="relative mt-7 flex items-end justify-between gap-4">
                    <p>
                      <span className="num-display text-6xl text-white sm:text-7xl">{stat.value}</span>
                      {stat.unit && <span className="ml-1 text-xl text-white/60">{stat.unit}</span>}
                      <span className="mt-1.5 block text-xs text-white/65">{stat.label}</span>
                    </p>
                    {(emergency.accepted_responders ?? []).length > 0 && (
                      <span className="flex items-center pb-1">
                        {emergency.accepted_responders.slice(0, 4).map((responder, index) => (
                          <span
                            key={responder.id}
                            style={{ zIndex: 10 - index }}
                            title={responder.name}
                            className={`-ml-2.5 flex h-11 w-11 items-center justify-center rounded-full text-xs font-semibold text-ink ring-2 ring-[#2a2a2e] first:ml-0 ${
                              responder.assignment_role === 'primary' ? 'bg-sand-200' : 'bg-sky-200'
                            }`}
                          >
                            {initialsOf(responder.name)}
                          </span>
                        ))}
                      </span>
                    )}
                  </div>

                  {ambulanceArrived && (
                    <p className="relative mt-5 flex items-center gap-2.5 rounded-[1.2rem] bg-white/12 p-3 text-sm" role="status">
                      <Ambulance size={17} aria-hidden="true" className="shrink-0" />
                      {ambulanceSentence(emergency)}
                    </p>
                  )}
                </section>

                <div className="mt-6 flex flex-wrap gap-4">
                  <KeyButton icon={MapIcon} label="View map" onClick={() => setMapOpen(true)} tone="dark" />
                  {isResolved ? (
                    <KeyButton icon={Home} label="Return home" onClick={onExit} />
                  ) : (
                    <>
                      <KeyButton
                        icon={ambulanceArrived ? Check : Ambulance}
                        label={ambulanceArrived ? 'Ambulance here' : 'Ambulance arrived?'}
                        onClick={() => setConfirm('ambulance')}
                        tone={ambulanceArrived ? 'done' : 'red'}
                        disabled={ambulanceArrived}
                      />
                      <KeyButton icon={ShieldCheck} label="All handled" onClick={() => setConfirm('handled')} tone="sand" />
                    </>
                  )}
                  <KeyButton icon={FileText} label="Alert details" onClick={() => setDetailsOpen(true)} />
                </div>
              </div>

              {/* The search, drawn: ripples while searching, the doctor coming in once someone accepts */}
              <RadarStage
                phase={phase}
                radiusKm={radius}
                secondsLeft={secondsLeft}
                expansionSeconds={EXPANSION_SECONDS}
                matched={matched}
                scene={{ lat: emergency.latitude, lng: emergency.longitude }}
                primary={
                  hasPrimary
                    ? { lat: emergency.primary_responder_latitude, lng: emergency.primary_responder_longitude, name: primaryName }
                    : null
                }
                eta={eta}
                className="mx-auto max-w-[21rem]"
              />
            </div>

            <FirstAidGuidance
              emergencyId={id}
              emergencyType={emergency.emergency_type}
              description={emergency.description}
              className="mt-12"
            />
          </div>

          {/* What has happened so far */}
          <Tray title={['Alert', 'timeline']} titleId="timeline-title" className="xl:sticky xl:top-6 xl:self-start">
            <ol className="space-y-4">
              {timeline.map((entry) => {
                const { time, period } = timeParts(entry.at);
                return (
                  <TimelineRow key={entry.key} top={`${period} · ${entry.label}`} big={time}>
                    {entry.body}
                  </TimelineRow>
                );
              })}
              {!accepted && !isResolved && (
                <TimelineRow top="Next" big="…">
                  <div className="flex items-center gap-3">
                    <IconTile icon={Radio} tone="sand" />
                    <p className="text-sm font-medium leading-snug text-ink-2">Waiting for a verified responder to accept.</p>
                  </div>
                </TimelineRow>
              )}
            </ol>
          </Tray>
        </div>
      </main>

      {/* The map is a pop-up, not another page: close it and you are right back here */}
      <Sheet open={mapOpen} onClose={() => setMapOpen(false)} labelledBy="map-sheet-title" wide>
        <div className="p-2.5">
          <div className="relative overflow-hidden rounded-[1.6rem]">
            <MapView
              height="min(62dvh, 30rem)"
              rounded="rounded-[1.6rem]"
              label="Map of the emergency and the responder"
              markers={markers}
              route={primaryOnMap}
              circle={!accepted && !isResolved ? { lat: emergency.latitude, lng: emergency.longitude, radiusKm: radius } : null}
              controlsTop={12}
              bottomInset={84}
            >
              <div className="pointer-events-none absolute inset-x-3 bottom-3 z-[650]">
                <div className="glass pointer-events-auto flex items-center gap-3 rounded-[1.4rem] p-2 pr-5 shadow-float">
                  {hasPrimary ? (
                    <>
                      <Avatar name={primaryName ?? 'Responder'} size={44} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium leading-tight">{primaryName ?? 'Responder'}</p>
                        <p className="truncate text-xs text-ink-3">{primaryRole ?? 'On the way'}</p>
                      </div>
                      <p className="num-display text-3xl">
                        {eta ?? '–'}
                        <span className="ml-1 text-sm font-normal tracking-normal text-ink-3">min</span>
                      </p>
                    </>
                  ) : (
                    <>
                      <IconTile icon={TypeIcon} tone="white" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium leading-tight">{isResolved ? 'Situation handled' : 'Your location'}</p>
                        <p className="truncate text-xs text-ink-3">{isResolved ? 'This alert is closed' : `Searching within ${areaKm} km`}</p>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </MapView>
            <button
              type="button"
              className="icon-btn icon-btn-float absolute left-3 top-3 z-[700]"
              onClick={() => setMapOpen(false)}
              aria-label="Close map"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <h2 id="map-sheet-title" className="sr-only">
            Map
          </h2>
        </div>
      </Sheet>

      {/* Alert details: only when asked for */}
      <Sheet open={detailsOpen} onClose={() => setDetailsOpen(false)} labelledBy="details-sheet-title">
        <div className="px-6 pb-6 pt-6">
          <div className="flex items-start justify-between gap-3">
            <IconTile icon={TypeIcon} size="lg" />
            <button type="button" className="icon-btn icon-btn-float" onClick={() => setDetailsOpen(false)} aria-label="Close">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <StackTitle lines={['Alert', 'details']} id="details-sheet-title" size="md" className="mt-5" />
          <dl className="mt-4 divide-y divide-line text-sm">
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
