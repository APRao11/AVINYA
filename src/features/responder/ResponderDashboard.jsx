import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Ambulance,
  BadgeCheck,
  Ban,
  Check,
  BellRing,
  ChevronDown,
  Clock3,
  HandHeart,
  LocateOff,
  Power,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
  UserPlus,
  UserRoundX,
  WifiOff,
} from 'lucide-react';
import AppShell from '../../components/AppShell.jsx';
import { HelpIconButton } from '../../components/Help.jsx';
import { Avatar, ConfirmSheet, EmptyState, Notice, Sheet, Snackbar, Spinner, useSnackbar } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { chime, startAlertLoop, stopAlertLoop, unlockAudio } from '../../lib/alerts.js';
import { emergencyTypeLabel } from '../../lib/emergencyTypes.js';
import { geoErrorKind, locateResponder } from '../../lib/geo.js';
import { enablePush, notificationPermission, onServiceWorkerMessage, showLocalAlert, syncPush } from '../../lib/push.js';
import { useEmergencySocket, useSocketConnected } from '../../lib/socket.js';
import { getStoredResponderId, local, RESPONDER_KEY } from '../../lib/storage.js';
import { formatISTTime } from '../../lib/time.js';
import { useWakeLock } from '../../lib/useWakeLock.js';
import AlertCard, { NewAlertSheet } from './AlertCard.jsx';
import MissionCard, { MissionMapSheet } from './MissionCard.jsx';
import ReadinessSheet, { useAlertReadiness } from './ReadinessSheet.jsx';
import { ImpactSheet, ImpactTeaser, useImpact } from './ResponderRecord.jsx';
import MapView from '../../components/MapView.jsx';

// How the page stays current. Alerts arrive by socket the moment they are sent; the 4 s poll and the
// refreshes on reconnect / return-to-page are safety nets. None of them wait for GPS: location is sent
// on its own 15 s loop, because a phone can take many seconds (or refuse) to answer.
const POLL_MS = 4000;
const GPS_MS = 15000;
const GPS_TIMEOUT_MS = 25000;
const GO_ONLINE_GPS_MS = 12000;

const LOCATION_WARNINGS = {
  unsupported: 'This browser cannot share your location. Location access is required for nearby emergency matching.',
  insecure: 'Location needs a secure (https) connection. Location access is required for nearby emergency matching.',
  denied:
    'Location access is required for nearby emergency matching. Allow location for this site in your browser settings, then refresh.',
  unavailable: "We couldn't get your current location. We'll keep trying every 15 seconds.",
  timeout: "Getting your location is taking too long. We'll keep trying every 15 seconds.",
  sync: "Your location couldn't be sent to AVINYA. We'll retry automatically.",
};

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('Timed out'), { kind: 'timeout' })), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function VerificationChip({ responder }) {
  if (responder.verified) {
    return (
      <span className="chip chip-mint">
        <BadgeCheck size={13} aria-hidden="true" />
        Verified
      </span>
    );
  }
  if (responder.verification_status === 'rejected') return <span className="chip chip-neutral">Not approved</span>;
  return (
    <span className="chip chip-warn">
      <Clock3 size={13} aria-hidden="true" />
      Pending verification
    </span>
  );
}

/** Small online/offline switch that lives in the header, out of the way of the alerts. */
function OnlineToggle({ online, busy, onToggle }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={online}
      aria-label="Available for alerts"
      onClick={onToggle}
      disabled={busy}
      className={`flex h-11 items-center gap-2.5 rounded-[1rem] pl-4 pr-1.5 text-sm font-semibold transition-colors disabled:opacity-60 ${
        online ? 'bg-surface text-mint-800 shadow-card' : 'bg-surface text-ink-2 shadow-card'
      }`}
    >
      {online ? 'Online' : 'Offline'}
      <span className={`relative h-8 w-[3.25rem] rounded-[0.8rem] transition-colors ${online ? 'bg-mint-500' : 'bg-line-strong'}`}>
        <span
          className={`absolute top-1 flex h-6 w-6 items-center justify-center rounded-[0.6rem] bg-white shadow transition-[left] ${
            online ? 'left-[1.5rem]' : 'left-1'
          }`}
        >
          {busy && <Spinner size={12} className="text-ink-3" />}
        </span>
      </span>
    </button>
  );
}

/** Shown when you are online and nothing needs you: calm, and one glance tells you it is working. */
function ListeningHero({ lastSync, connected, pushReady, wakeHeld }) {
  const tip = wakeHeld
    ? 'This screen stays on while you are online.'
    : pushReady
      ? "You'll get a notification even if the screen is off."
      : 'Keep this screen on so alerts reach you.';
  return (
    <section aria-label="Listening for alerts" className="card flex flex-col items-center rounded-[2rem] px-6 py-12 text-center">
      <div aria-hidden="true" className="relative flex h-44 w-44 items-center justify-center">
        {[0, 1, 2].map((index) => (
          <span
            key={index}
            className="absolute inset-0 animate-ring-out rounded-full border-2 border-mint-500/60"
            style={{ animationDelay: `${index}s` }}
          />
        ))}
        <span className="relative flex h-16 w-16 items-center justify-center rounded-[1.4rem] bg-mint-500 text-white shadow-float">
          <ShieldCheck size={30} strokeWidth={2.4} />
        </span>
      </div>
      <h2 className="mt-3 text-2xl">Listening for emergencies</h2>
      <p className="mt-0.5 text-sm text-ink-2">Within 2 km of you</p>
      <p className="mt-3 flex items-center gap-2 text-xs font-semibold text-ink-3 tnum">
        {connected ? (
          <>
            <span className="h-2 w-2 rounded-full bg-mint-500" aria-hidden="true" />
            Live{lastSync ? ` · checked ${formatISTTime(lastSync)}` : ''}
          </>
        ) : (
          <>
            <WifiOff size={13} aria-hidden="true" />
            Reconnecting…
          </>
        )}
      </p>
      <p className="mt-1 text-xs font-semibold text-ink-3">{tip}</p>
    </section>
  );
}

/** Where alerts can reach you from: your position and the 2 km area around it. */
function CoverageCard({ online, location, connected }) {
  const markers = location ? [{ id: 'me', kind: 'self', lat: location.latitude, lng: location.longitude, title: 'You' }] : [];
  return (
    <section aria-labelledby="coverage-title" className="card overflow-hidden rounded-[1.9rem] p-2">
      <div className="flex items-center justify-between px-3 pb-2.5 pt-2">
        <h2 id="coverage-title" className="section-title text-base">
          Your area
        </h2>
        <span className={`chip ${online ? 'chip-mint' : 'chip-neutral'}`}>
          <span className={`h-2 w-2 rounded-full ${online && connected ? 'bg-mint-500' : 'bg-line-strong'}`} aria-hidden="true" />
          {online ? (connected ? 'Live' : 'Reconnecting') : 'Offline'}
        </span>
      </div>
      <MapView
        height={190}
        rounded="rounded-[1.4rem]"
        label="Your location and alert area"
        markers={markers}
        circle={location && online ? { lat: location.latitude, lng: location.longitude, radiusKm: 2 } : null}
        legend={false}
        dim={!online}
        emptyText={online ? 'Finding your location…' : 'Go online to share your location.'}
      />
      <p className="px-3 pb-1.5 pt-2.5 text-xs font-medium text-ink-3">
        {online ? 'Emergencies within 2 km of you will reach you here.' : 'You are not receiving alerts.'}
      </p>
    </section>
  );
}

/** One glance: will alerts actually reach this phone? Details open in a sheet. */
function ReadinessCard({ online, readiness, onOpen }) {
  const problems = readiness.problems.length;
  const ok = problems === 0;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className="card flex w-full items-center gap-3.5 rounded-[1.9rem] p-4 text-left transition hover:-translate-y-0.5 hover:shadow-float"
    >
      <span
        className={`tile h-12 w-12 ${ok ? 'text-mint-700' : 'bg-sand-100 text-warn-700'}`}
      >
        {ok ? <BellRing size={23} aria-hidden="true" /> : <TriangleAlert size={23} aria-hidden="true" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-lg font-semibold leading-tight">{ok ? 'Alerts are set up' : 'Check your alerts'}</span>
        <span className="block text-sm text-ink-3">
          {ok ? 'Sound, notifications and location look good.' : `${problems} thing${problems === 1 ? '' : 's'} to fix so alerts reach you.`}
        </span>
      </span>
    </button>
  );
}

function AccountSheet({ open, onClose, current, verifiedResponders, onSwitch }) {
  const titleId = useId();
  return (
    <Sheet open={open} onClose={onClose} labelledBy={titleId}>
      {current && (
        <div className="p-5 sm:p-6">
          <div className="flex items-center gap-3.5">
            <Avatar name={current.name} size={56} />
            <div className="min-w-0">
              <h2 id={titleId} className="truncate text-xl">
                {current.name}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-3">
                {current.role}
                <VerificationChip responder={current} />
              </div>
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-2.5 text-sm">
            <div className="rounded-2xl bg-subtle p-3">
              <dt className="text-xs font-semibold text-ink-3">Qualification</dt>
              <dd className="font-semibold">{current.qualification}</dd>
            </div>
            <div className="rounded-2xl bg-subtle p-3">
              <dt className="text-xs font-semibold text-ink-3">Institution</dt>
              <dd className="font-semibold">{current.institution}</dd>
            </div>
          </dl>

          {verifiedResponders.length > 0 && (
            <fieldset className="mt-6">
              <legend className="kicker mb-2">Demo: view as another responder</legend>
              <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
                {verifiedResponders.map((responder) => {
                  const selected = responder.id === current.id;
                  return (
                    <label key={responder.id} className={`flex cursor-pointer items-center gap-3 p-3 ${selected ? 'bg-navy-50' : 'hover:bg-subtle'}`}>
                      <input
                        type="radio"
                        name="demo-responder"
                        className="sr-only"
                        checked={selected}
                        onChange={() => onSwitch(responder.id)}
                      />
                      <Avatar name={responder.name} size={36} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{responder.name}</span>
                        <span className="flex items-center gap-1.5 text-xs text-ink-3">
                          {responder.role} ·
                          <span className={`h-2 w-2 rounded-full ${responder.available ? 'bg-mint-500' : 'bg-line-strong'}`} aria-hidden="true" />
                          {responder.available ? 'online' : 'offline'}
                        </span>
                      </span>
                      {selected && <Check size={20} aria-hidden="true" className="text-navy-800" />}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          <div className="mt-5 flex flex-col gap-2.5">
            <Link to="/responder/register" className="btn btn-soft">
              <UserPlus size={18} aria-hidden="true" />
              Register a new responder
            </Link>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

export default function ResponderDashboard() {
  const routerLocation = useLocation();
  const registeredId = routerLocation.state?.registeredId ?? null;

  const [responders, setResponders] = useState([]);
  const [listState, setListState] = useState('loading');
  const [listError, setListError] = useState(null);
  const [currentId, setCurrentId] = useState(null);
  const [online, setOnline] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [feed, setFeed] = useState(null);
  const [feedState, setFeedState] = useState('idle');
  const [feedError, setFeedError] = useState(null);
  const [locationIssue, setLocationIssue] = useState(null);
  const [myLocation, setMyLocation] = useState(null);
  const [lastSync, setLastSync] = useState(null);
  const [busy, setBusy] = useState({});
  const [confirm, setConfirm] = useState(null); // { kind: 'handled' | 'ambulance' | 'cannot', item }
  const [accountOpen, setAccountOpen] = useState(false);
  const [readinessOpen, setReadinessOpen] = useState(false);
  const [impactOpen, setImpactOpen] = useState(false);
  const [mapItemId, setMapItemId] = useState(null);
  const [popupId, setPopupId] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const { snack, show: notify, hide: hideSnack } = useSnackbar();
  const connected = useSocketConnected();

  const currentIdRef = useRef(null);
  currentIdRef.current = currentId;
  const onlineRef = useRef(false);
  onlineRef.current = online;
  const feedRun = useRef({ running: false, again: false });
  const gpsRun = useRef(false);
  const seenAlerts = useRef(new Set());

  const current = responders.find((responder) => responder.id === currentId) ?? null;
  const verifiedResponders = responders.filter((responder) => responder.verified);

  const wakeHeld = useWakeLock(online);
  const readiness = useAlertReadiness({ responderId: currentId, online, locationIssue, wakeHeld });

  const updateResponder = useCallback((updated) => {
    if (!updated) return;
    setResponders((list) => list.map((responder) => (responder.id === updated.id ? { ...responder, ...updated } : responder)));
  }, []);

  // ---------- identify the current responder ----------
  const loadResponders = useCallback(async () => {
    try {
      const { responders: list } = await api('/api/responders');
      setResponders(list);
      setListState('ready');
      return list;
    } catch (error) {
      setListError(error.message);
      setListState('error');
      return null;
    }
  }, []);

  const chooseInitialResponder = useCallback(async () => {
    setListState('loading');
    const list = await loadResponders();
    if (!list) return;
    const stored = getStoredResponderId();
    const chosen =
      (registeredId && list.find((responder) => responder.id === registeredId)) ||
      (stored && list.find((responder) => responder.id === stored)) ||
      list.find((responder) => responder.verified);
    if (chosen) {
      local.set(RESPONDER_KEY, chosen.id);
      setCurrentId(chosen.id);
      setOnline(Boolean(chosen.verified && chosen.available));
    }
  }, [loadResponders, registeredId]);

  useEffect(() => {
    chooseInitialResponder();
  }, [chooseInitialResponder]);

  // ---------- alerts: fetch the feed (never waits for GPS) ----------
  const loadFeed = useCallback(
    async (responderId) => {
      setFeedState((state) => (state === 'ready' ? 'ready' : 'loading'));
      try {
        const data = await api(`/api/responder/emergencies?responder_id=${responderId}`);
        if (responderId !== currentIdRef.current) return;
        setFeed(data);
        setFeedState('ready');
        setFeedError(null);
        setLastSync(Date.now());
        if (data.responder_location) {
          setMyLocation({ latitude: data.responder_location.latitude, longitude: data.responder_location.longitude });
        }
      } catch (error) {
        if (responderId !== currentIdRef.current) return;
        if (error.status === 403) {
          setOnline(false);
          setFeed(null);
          setFeedState('idle');
          notify('warn', error.message);
          loadResponders();
        } else {
          setFeedError(error.message);
          setFeedState('error');
        }
      }
    },
    [loadResponders, notify],
  );

  /** Refresh now. Overlapping calls are merged into one follow-up request, so nothing is missed or doubled. */
  const refreshFeed = useCallback(async () => {
    const responderId = currentIdRef.current;
    if (!responderId || !onlineRef.current) return;
    if (feedRun.current.running) {
      feedRun.current.again = true;
      return;
    }
    feedRun.current.running = true;
    try {
      await loadFeed(responderId);
    } finally {
      feedRun.current.running = false;
      if (feedRun.current.again) {
        feedRun.current.again = false;
        refreshFeed();
      }
    }
  }, [loadFeed]);

  // ---------- location: its own loop, never blocks alerts ----------
  const syncLocation = useCallback(async () => {
    const responderId = currentIdRef.current;
    if (!responderId || gpsRun.current) return;
    gpsRun.current = true;
    try {
      const coords = await withTimeout(locateResponder(), GPS_TIMEOUT_MS);
      setMyLocation(coords);
      setLocationIssue(null);
      try {
        await api(`/api/responders/${responderId}/location`, {
          method: 'PATCH',
          body: { latitude: coords.latitude, longitude: coords.longitude },
        });
      } catch {
        setLocationIssue('sync');
      }
    } catch (error) {
      setLocationIssue(geoErrorKind(error));
    } finally {
      gpsRun.current = false;
    }
  }, []);

  // While online: refresh now, then keep the feed current (poll) and the location current (GPS loop).
  useEffect(() => {
    if (!online || !currentId) return undefined;
    refreshFeed();
    syncLocation();
    const poll = setInterval(refreshFeed, POLL_MS);
    const gps = setInterval(() => {
      if (document.visibilityState === 'visible') syncLocation();
    }, GPS_MS);
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      refreshFeed();
      syncLocation();
    };
    const onNetwork = () => refreshFeed();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onNetwork);
    return () => {
      clearInterval(poll);
      clearInterval(gps);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onNetwork);
    };
  }, [online, currentId, refreshFeed, syncLocation]);

  // Catch up on anything missed while the socket was down.
  useEffect(() => {
    if (online && connected) refreshFeed();
  }, [online, connected, refreshFeed]);

  // The instant an alert is sent, the server pushes it here. Refresh immediately.
  useEmergencySocket({
    joinEvent: 'joinResponder',
    leaveEvent: 'leaveResponder',
    id: currentId,
    enabled: online,
    onUpdate: (payload) => {
      if (payload?.reason === 'resolved') {
        notify('info', `${payload.handled_by_type || 'Someone'} said emergency #${payload.emergencyId} was handled.`);
      }
      refreshFeed();
    },
  });

  // Messages from the service worker (a push arrived, or a notification was tapped).
  useEffect(
    () =>
      onServiceWorkerMessage((message) => {
        if (message.type === 'push-alert' || message.type === 'push-open') refreshFeed();
        if (message.type === 'push-resubscribe' && currentIdRef.current) syncPush(currentIdRef.current);
      }),
    [refreshFeed],
  );

  // Register this phone for closed-app alerts whenever permission is already granted.
  useEffect(() => {
    if (online && currentId) syncPush(currentId).then(readiness.refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, currentId]);

  // Browsers only allow sound after a tap; the first tap anywhere while online unlocks it.
  useEffect(() => {
    if (!online) return undefined;
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, [online]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  // ---------- online / offline ----------
  async function goOnline() {
    const responderId = currentId;
    unlockAudio(); // inside the tap, so the alert sound is allowed later
    if (notificationPermission() === 'default') enablePush(responderId).then(readiness.refresh);
    setToggling(true);
    try {
      const coords = await withTimeout(locateResponder(), GO_ONLINE_GPS_MS);
      setMyLocation(coords);
      setLocationIssue(null);
      try {
        await api(`/api/responders/${responderId}/location`, {
          method: 'PATCH',
          body: { latitude: coords.latitude, longitude: coords.longitude },
        });
      } catch {
        setLocationIssue('sync');
      }
    } catch (error) {
      setLocationIssue(geoErrorKind(error));
    }
    try {
      const { responder } = await api(`/api/responders/${responderId}/availability`, {
        method: 'PATCH',
        body: { available: true },
      });
      updateResponder(responder);
      setOnline(true);
      notify('ok', "You're online. Nearby alerts will appear here.");
    } catch (error) {
      notify('error', error.message);
    } finally {
      setToggling(false);
    }
  }

  async function goOffline() {
    setToggling(true);
    try {
      const { responder } = await api(`/api/responders/${currentId}/availability`, {
        method: 'PATCH',
        body: { available: false },
      });
      updateResponder(responder);
      setOnline(false);
      setFeed(null);
      setFeedState('idle');
      setPopupId(null);
      notify('info', "You're offline. You won't receive alerts.");
    } catch (error) {
      notify('error', error.message);
    } finally {
      setToggling(false);
    }
  }

  function switchResponder(id) {
    const next = responders.find((responder) => responder.id === id);
    if (!next) return;
    local.set(RESPONDER_KEY, id);
    setCurrentId(id);
    setOnline(Boolean(next.verified && next.available));
    setFeed(null);
    setFeedState('idle');
    setFeedError(null);
    hideSnack();
    setLocationIssue(null);
    setMyLocation(null);
    setPopupId(null);
    setMapItemId(null);
    seenAlerts.current = new Set();
    setAccountOpen(false);
  }

  // ---------- alert actions ----------
  const setItemBusy = (id, action) => setBusy((state) => ({ ...state, [id]: action }));

  async function accept(item) {
    setItemBusy(item.id, 'accept');
    try {
      const result = await api(`/api/emergencies/${item.id}/accept`, { method: 'PATCH', body: { responder_id: currentId } });
      setPopupId(null);
      notify('ok', result.message);
      await loadFeed(currentId);
    } catch (error) {
      notify('error', error.message);
      if (error.status === 403) syncLocation();
    } finally {
      setItemBusy(item.id, null);
    }
  }

  async function decline(item) {
    setItemBusy(item.id, 'decline');
    try {
      await api(`/api/emergencies/${item.id}/reject`, { method: 'PATCH', body: { responder_id: currentId } });
      setPopupId(null);
      notify('info', `Alert #${item.id} declined for your account. Other eligible responders remain notified.`);
      await loadFeed(currentId);
    } catch (error) {
      notify('error', error.message);
    } finally {
      setItemBusy(item.id, null);
    }
  }

  async function runConfirmed() {
    if (!confirm) return;
    const { kind, item } = confirm;
    setItemBusy(item.id, kind === 'cannot' ? 'cannot' : kind);
    try {
      if (kind === 'handled') {
        await api(`/api/emergencies/${item.id}/handled`, { method: 'PATCH', body: { responder_id: currentId } });
        notify('ok', `Emergency #${item.id} marked as handled. The caller and other responders were notified.`);
      } else if (kind === 'ambulance') {
        await api(`/api/emergencies/${item.id}/ambulance-status`, {
          method: 'PATCH',
          body: { ambulance_arrived: true, responder_id: currentId },
        });
        notify('ok', 'Ambulance marked as arrived. The caller and other responders were told.');
      } else {
        await api(`/api/emergencies/${item.id}/reject`, { method: 'PATCH', body: { responder_id: currentId } });
        notify('info', "Okay. The caller was told you can't make it, and other responders stay alerted.");
      }
      await loadFeed(currentId);
    } catch (error) {
      notify('error', error.message);
    } finally {
      setItemBusy(item.id, null);
      setConfirm(null);
    }
  }

  // ---------- derived lists ----------
  const items = useMemo(() => feed?.emergencies ?? [], [feed]);
  const missions = useMemo(() => items.filter((item) => item.responder_status === 'accepted'), [items]);
  const incoming = useMemo(
    () => items.filter((item) => item.responder_status === 'incoming' && item.status !== 'resolved'),
    [items],
  );
  const declined = useMemo(
    () => items.filter((item) => item.responder_status === 'rejected' && item.status !== 'resolved'),
    [items],
  );
  const unresolvedIncoming = incoming.length;

  // Tell me when someone joins as my backup, or when my role on an emergency changes.
  const teamSeen = useRef(new Map()); // emergency id -> { role, ids }
  useEffect(() => {
    if (!feed) return;
    const seen = teamSeen.current;
    for (const item of missions) {
      if (item.status === 'resolved') continue;
      const role = item.responder_assignment_role;
      const team = item.accepted_responders ?? [];
      const ids = new Set(team.map((responder) => responder.id));
      const before = seen.get(item.id);
      seen.set(item.id, { role, ids });
      if (!before) continue; // first sighting: nothing changed yet

      if (before.role !== role) {
        if (role === 'primary') {
          notify('ok', `You're now the primary responder for emergency #${item.id}. Head to the scene.`);
        } else {
          const lead = team.find((responder) => responder.assignment_role === 'primary');
          notify('info', `${lead?.name ?? 'Another responder'} is closer and now leads emergency #${item.id}. You're backup.`);
        }
        chime();
        continue;
      }
      if (role === 'primary') {
        const joined = team.filter((responder) => responder.id !== currentId && !before.ids.has(responder.id));
        if (joined.length) {
          const names = joined.map((responder) => `${responder.name}${responder.role ? ` (${responder.role})` : ''}`).join(' and ');
          notify('ok', `${names} joined you as backup on emergency #${item.id}.`);
          chime();
        }
      }
    }
  }, [feed, missions, currentId, notify]);

  useEffect(() => {
    teamSeen.current = new Map();
  }, [currentId]);

  // Refresh the record whenever something I took part in changes state.
  const recordKey = missions.map((item) => `${item.id}:${item.status}:${item.responder_assignment_role}`).join('|');
  const impact = useImpact(currentId, `${recordKey}:${impactOpen}`);
  const mapItem = mapItemId ? missions.find((item) => item.id === mapItemId) ?? null : null;

  // Pop up the newest unseen alert that nobody has taken yet, and make a noise about it.
  useEffect(() => {
    if (!online || !feed) return;
    const fresh = incoming.filter((item) => item.accepted_count === 0 && !seenAlerts.current.has(item.id));
    incoming.forEach((item) => seenAlerts.current.add(item.id));
    if (!fresh.length) return;
    setPopupId((currentPopup) => currentPopup ?? fresh[0].id);
    if (document.visibilityState === 'hidden') showLocalAlert(fresh[0], emergencyTypeLabel(fresh[0].emergency_type));
  }, [feed, online, incoming]);

  const popupItem = popupId ? items.find((item) => item.id === popupId) : null;
  useEffect(() => {
    if (popupId && (!popupItem || popupItem.responder_status !== 'incoming' || popupItem.status === 'resolved')) {
      setPopupId(null);
    }
  }, [popupId, popupItem]);

  const popupOpen = Boolean(popupItem) && online;
  useEffect(() => {
    if (popupOpen) startAlertLoop();
    else stopAlertLoop();
    return stopAlertLoop;
  }, [popupOpen]);

  useEffect(() => {
    document.title =
      online && unresolvedIncoming > 0 ? `(${unresolvedIncoming}) New emergency · AVINYA` : 'Responder · AVINYA';
  }, [online, unresolvedIncoming]);

  useEffect(
    () => () => {
      document.title = 'AVINYA';
    },
    [],
  );

  // ---------- render ----------
  const needsAttention = online && readiness.problems.length > 0;

  const header = current && (
    <header className="glass sticky top-0 z-[1050] lg:bg-transparent lg:backdrop-blur-none">
      <div className="mx-auto flex h-[4.5rem] max-w-6xl items-center gap-2 px-4 sm:px-6">
        <button
          type="button"
          onClick={() => setAccountOpen(true)}
          aria-haspopup="dialog"
          className="flex min-w-0 items-center gap-2.5 rounded-[1.1rem] bg-surface py-1 pl-1 pr-2.5 text-left shadow-card transition hover:shadow-float"
        >
          <Avatar name={current.name} size={38} />
          <span className="hidden min-w-0 sm:block">
            <span className="block max-w-32 truncate font-semibold leading-tight">{current.name}</span>
            <span className="block text-xs text-ink-3">{current.role}</span>
          </span>
          <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-ink-3" />
        </button>
        <div className="ml-auto flex items-center gap-1.5">
          {needsAttention && (
            <button
              type="button"
              onClick={() => setReadinessOpen(true)}
              className="flex h-11 items-center gap-1.5 rounded-[1rem] bg-sand-200 px-3.5 text-sm font-semibold text-ink"
              aria-label={`${readiness.problems.length} thing${readiness.problems.length === 1 ? '' : 's'} to check so alerts reach you`}
            >
              <TriangleAlert size={16} aria-hidden="true" />
              <span className="hidden min-[400px]:inline">Check alerts</span>
            </button>
          )}
          {current.verified && (
            <button
              type="button"
              onClick={() => setImpactOpen(true)}
              aria-haspopup="dialog"
              className="flex h-11 items-center gap-1.5 rounded-[1rem] bg-surface px-3.5 text-sm font-semibold text-ink shadow-card transition hover:shadow-float [&_svg]:text-urgent-600"
            >
              <HandHeart size={17} aria-hidden="true" />
              <span className="hidden sm:inline">Your impact</span>
              <span className="sr-only sm:hidden">Your impact</span>
            </button>
          )}
          {current.verified && <OnlineToggle online={online} busy={toggling} onToggle={() => (online ? goOffline() : goOnline())} />}
          <HelpIconButton className="icon-btn-float lg:hidden" />
        </div>
      </div>
    </header>
  );

  // ---------- states without a usable account ----------
  let simpleBody = null;
  if (listState === 'loading') {
    simpleBody = (
      <div className="flex items-center justify-center gap-3 py-24" role="status">
        <Spinner size={26} className="text-navy-700" />
        <span className="text-lg font-semibold">Loading your dashboard…</span>
      </div>
    );
  } else if (listState === 'error') {
    simpleBody = (
      <Notice
        tone="error"
        title="We couldn't load the dashboard"
        action={
          <button type="button" className="btn btn-light btn-sm" onClick={chooseInitialResponder}>
            <RefreshCw size={15} aria-hidden="true" />
            Try again
          </button>
        }
      >
        {listError}
      </Notice>
    );
  } else if (!current) {
    simpleBody = (
      <div className="card">
        <EmptyState
          icon={UserRoundX}
          title="No verified responders yet"
          action={
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Link to="/responder/register" className="btn btn-dark">
                Join as a responder
              </Link>
              <Link to="/admin" className="btn btn-soft">
                Open admin review
              </Link>
            </div>
          }
        >
          Register as a responder. Once an admin verifies you, you can go online here.
        </EmptyState>
      </div>
    );
  } else if (!current.verified) {
    const rejected = current.verification_status === 'rejected';
    simpleBody = (
      <div className="card p-6 text-center">
        <span className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${rejected ? 'bg-navy-50 text-ink-2' : 'bg-warn-50 text-warn-700'}`}>
          {rejected ? <Ban size={28} aria-hidden="true" /> : <Clock3 size={28} aria-hidden="true" />}
        </span>
        <h2 className="mt-4 text-xl">{rejected ? 'Registration not approved' : 'Pending verification'}</h2>
        <p className="mx-auto mt-1 max-w-sm text-sm text-ink-3">
          {rejected
            ? "Your registration wasn't approved. You can't go online or receive alerts."
            : 'An admin must verify your document before you can go online and receive alerts.'}
        </p>
        {!rejected && (
          <ol className="mx-auto mt-6 max-w-xs space-y-3 text-left text-sm">
            <li className="flex items-center gap-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-mint-500 text-white">
                <Check size={15} strokeWidth={3} aria-hidden="true" />
              </span>
              <span className="font-semibold">Registration submitted</span>
            </li>
            <li className="flex items-center gap-3" aria-current="step">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-navy-800 text-xs font-semibold text-white ring-4 ring-navy-100">2</span>
              <span className="font-semibold">Admin reviews your document</span>
            </li>
            <li className="flex items-center gap-3 text-ink-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-line text-xs font-semibold">3</span>
              Go online and receive alerts
            </li>
          </ol>
        )}
      </div>
    );
  }

  const firstName = current?.name?.replace(/^(dr\.?\s+)/i, '').split(/\s+/)[0] ?? '';
  const body = (
    <div className="mx-auto max-w-6xl px-4 pb-8 pt-2 sm:px-6 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-8">
    <div className="space-y-6">
      {/* Greeting and the three numbers that matter, large and light */}
      <section aria-label="Overview" className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5 pt-2">
        <h2 className="text-4xl font-medium tracking-[-0.045em] sm:text-5xl">
          Hello,
          <br />
          {firstName || 'responder'}
        </h2>
        <dl className="flex gap-7 sm:gap-10">
          {[
            { value: online ? incoming.length : '–', label: 'New alerts' },
            { value: online ? missions.filter((item) => item.status !== 'resolved').length : '–', label: 'Responding' },
            { value: '2', unit: 'km', label: 'Your area' },
          ].map((stat) => (
            <div key={stat.label} className="flex flex-col-reverse">
              <dt className="mt-1.5 text-sm text-ink-3">{stat.label}</dt>
              <dd className="num-display text-5xl sm:text-6xl">
                {stat.value}
                {stat.unit && <span className="ml-1 text-xl font-normal tracking-normal text-ink-3">{stat.unit}</span>}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {online && locationIssue && (
        <Notice tone="warn" icon={LocateOff}>
          {LOCATION_WARNINGS[locationIssue] ?? LOCATION_WARNINGS.unavailable}
        </Notice>
      )}
      {online && feed && feed.location_status !== 'fresh' && feed.message && (
        <Notice tone="warn" icon={LocateOff}>
          {feed.message}
        </Notice>
      )}

      {!online ? (
        <section aria-label="Offline" className="card flex flex-col items-center rounded-[2rem] px-6 py-14 text-center">
          <span className="flex h-20 w-20 items-center justify-center rounded-[1.6rem] bg-subtle text-ink-3">
            <Power size={34} aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-2xl">You're offline</h2>
          <p className="mt-1 max-w-xs text-sm text-ink-3">Go online to share your location and get emergency alerts near you.</p>
          <button type="button" className="btn btn-dark btn-lg mt-7" onClick={goOnline} disabled={toggling}>
            {toggling ? <Spinner size={20} /> : <Power size={20} aria-hidden="true" />}
            Go online
          </button>
        </section>
      ) : feedState === 'loading' && !feed ? (
        <div className="flex items-center justify-center gap-3 py-16" role="status">
          <Spinner size={22} className="text-navy-700" />
          <span className="font-semibold">Checking for nearby alerts…</span>
        </div>
      ) : feedState === 'error' && !feed ? (
        <Notice
          tone="error"
          title="We couldn't load alerts"
          action={
            <button type="button" className="btn btn-light btn-sm" onClick={refreshFeed}>
              <RefreshCw size={15} aria-hidden="true" />
              Try again
            </button>
          }
        >
          {feedError}
        </Notice>
      ) : (
        <>
          {missions.length > 0 && (
            <section aria-labelledby="missions-title" className="space-y-3">
              <h2 id="missions-title" className="section-title">
                You are responding
              </h2>
              {missions.map((item) => (
                <MissionCard
                  key={item.id}
                  item={item}
                  myId={currentId}
                  myName={current?.name}
                  now={now}
                  busyAction={busy[item.id]}
                  onMap={(target) => setMapItemId(target.id)}
                  onAmbulance={(target) => setConfirm({ kind: 'ambulance', item: target })}
                  onHandled={(target) => setConfirm({ kind: 'handled', item: target })}
                  onCannot={(target) => setConfirm({ kind: 'cannot', item: target })}
                />
              ))}
            </section>
          )}

          {incoming.length > 0 && (
            <section aria-labelledby="new-alerts-title">
              <div className="mb-2.5 flex items-center gap-2">
                <h2 id="new-alerts-title" className="section-title">
                  New alerts
                </h2>
                <span className="min-w-6 rounded-full bg-urgent-600 px-1.5 text-center text-xs font-semibold leading-6 text-white tnum">
                  {incoming.length}
                </span>
                <span className="ml-auto flex items-center gap-1.5 text-xs font-semibold text-ink-3 tnum" role="status">
                  <span className={`h-2 w-2 rounded-full ${connected ? 'bg-mint-500' : 'bg-warn-700'}`} aria-hidden="true" />
                  {connected ? 'Live' : 'Reconnecting…'}
                </span>
              </div>
              <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {incoming.map((item) => (
                  <li key={item.id}>
                    <AlertCard item={item} online={online} busyAction={busy[item.id]} now={now} onAccept={accept} onDecline={decline} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {missions.length === 0 && incoming.length === 0 && (
            <ListeningHero lastSync={lastSync} connected={connected} pushReady={readiness.pushReady} wakeHeld={wakeHeld} />
          )}

          {feedState === 'error' && feed && (
            <p className="text-sm font-semibold text-warn-700" role="status">
              Couldn't refresh just now. Showing the last update.
            </p>
          )}

          {declined.length > 0 && (
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center gap-2 rounded-full px-2 py-2 text-sm font-semibold text-ink-3 hover:text-ink [&::-webkit-details-marker]:hidden">
                <ChevronDown size={16} aria-hidden="true" className="transition-transform group-open:rotate-180" />
                Declined <span className="tnum">({declined.length})</span>
              </summary>
              <ul className="mt-2 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {declined.map((item) => (
                  <li key={item.id}>
                    <AlertCard item={item} online={online} busyAction={busy[item.id]} now={now} onAccept={accept} onDecline={decline} />
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>

    <aside aria-labelledby="shift-title" className="panel mt-8 space-y-3 p-3 lg:sticky lg:top-6 lg:mt-0">
      <h2 id="shift-title" className="px-3 pb-1 pt-3 text-3xl font-medium tracking-[-0.04em]">
        Your
        <br />
        shift
      </h2>
      <CoverageCard online={online} location={myLocation} connected={connected} />
      <ReadinessCard online={online} readiness={readiness} onOpen={() => setReadinessOpen(true)} />
      <ImpactTeaser record={impact} onOpen={() => setImpactOpen(true)} />
    </aside>
    </div>
  );

  const confirmItem = confirm?.item ?? null;
  const confirmBusy = Boolean(confirmItem && busy[confirmItem.id]);

  return (
    <AppShell bare>
      {simpleBody ? (
        <div className="mx-auto max-w-xl px-4">
          <div className="flex h-16 items-center px-1">
            <h1 className="text-xl">{current ? current.name : 'Responder'}</h1>
            <HelpIconButton className="ml-auto lg:hidden" />
          </div>
          {current && <h1 className="sr-only">Responder dashboard</h1>}
          <div className="pt-2">{simpleBody}</div>
        </div>
      ) : (
        <>
          <h1 className="sr-only">Responder dashboard</h1>
          {header}
          {body}
        </>
      )}

      <Snackbar snack={snack} onClose={hideSnack} />

      <NewAlertSheet
        item={popupOpen ? popupItem : null}
        now={now}
        busyAction={popupItem ? busy[popupItem.id] : null}
        onAccept={accept}
        onDecline={decline}
        onClose={() => setPopupId(null)}
      />

      <MissionMapSheet item={mapItem} myLocation={myLocation} onClose={() => setMapItemId(null)} />

      <ReadinessSheet open={readinessOpen} onClose={() => setReadinessOpen(false)} readiness={readiness} />

      <ImpactSheet open={impactOpen} onClose={() => setImpactOpen(false)} record={impact} name={current?.name} />

      <AccountSheet
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        current={current}
        verifiedResponders={verifiedResponders}
        onSwitch={switchResponder}
      />

      <ConfirmSheet
        open={confirm?.kind === 'handled'}
        icon={ShieldCheck}
        tone="mint"
        title="Mark this emergency as handled?"
        confirmLabel="Yes, it's handled"
        busy={confirmBusy}
        onConfirm={runConfirmed}
        onCancel={() => setConfirm(null)}
      >
        <p>The caller and other responders will be told the situation is handled. This can't be undone.</p>
      </ConfirmSheet>

      <ConfirmSheet
        open={confirm?.kind === 'ambulance'}
        icon={Ambulance}
        title="Has the ambulance arrived?"
        confirmLabel="Yes, it's here"
        busy={confirmBusy}
        onConfirm={runConfirmed}
        onCancel={() => setConfirm(null)}
      >
        <p>Only confirm when the ambulance is physically at the scene. The caller and other responders will be told.</p>
      </ConfirmSheet>

      <ConfirmSheet
        open={confirm?.kind === 'cannot'}
        icon={UserRoundX}
        tone="warn"
        title="You can't make it?"
        confirmLabel="Yes, I can't make it"
        cancelLabel="Keep responding"
        busy={confirmBusy}
        onConfirm={runConfirmed}
        onCancel={() => setConfirm(null)}
      >
        <p>The caller will see that you are no longer coming, and we'll keep alerting other responders nearby.</p>
      </ConfirmSheet>
    </AppShell>
  );
}
