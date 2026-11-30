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
  Radio,
  UserPlus,
  UserRound,
  UserRoundX,
  WifiOff,
} from 'lucide-react';
import AppShell from '../../components/AppShell.jsx';
import { HelpIconButton } from '../../components/Help.jsx';
import { Avatar, ConfirmSheet, EmptyState, Notice, Sheet, Snackbar, Spinner, useSnackbar } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { chime, startAlertLoop, stopAlertLoop, unlockAudio } from '../../lib/alerts.js';
import { emergencyTypeIcon, emergencyTypeLabel } from '../../lib/emergencyTypes.js';
import { geoErrorKind, locateResponder } from '../../lib/geo.js';
import { enablePush, notificationPermission, onServiceWorkerMessage, showLocalAlert, syncPush } from '../../lib/push.js';
import { useEmergencySocket, useSocketConnected } from '../../lib/socket.js';
import { getStoredResponderId, local, RESPONDER_KEY } from '../../lib/storage.js';
import { formatISTTime, parseServerTime } from '../../lib/time.js';
import { useWakeLock } from '../../lib/useWakeLock.js';
import AlertCard, { NewAlertSheet } from './AlertCard.jsx';
import MissionPanel, { MissionMapSheet } from './MissionCard.jsx';
import ReadinessSheet, { useAlertReadiness } from './ReadinessSheet.jsx';
import { ImpactSheet, useImpact } from './ResponderRecord.jsx';
import { RoleBadge } from './roles.jsx';
import { BigStat, CardRow, GlassCard, IconTile, KeyButton, Pin3D, ProgressDiscs, Stage, StackTitle, TimelineRow, Tray } from '../../components/studio.jsx';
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

const DAY_PARTS = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });

/** { day: '24', month: 'Nov' } in India time, for the big timeline dates. */
function shortDate(value) {
  const time = parseServerTime(value);
  if (time === null) return { day: '–', month: '' };
  const parts = Object.fromEntries(DAY_PARTS.formatToParts(new Date(time)).map((part) => [part.type, part.value]));
  return { day: parts.day, month: parts.month };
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

  // When an alert I haven't answered gets its primary responder, say so: I can still accept as backup.
  const primarySeen = useRef(new Map()); // incoming alert id -> accepted count last seen
  useEffect(() => {
    if (!feed) return;
    const seen = primarySeen.current;
    for (const item of incoming) {
      const before = seen.get(item.id);
      seen.set(item.id, item.accepted_count);
      if (before === 0 && item.accepted_count > 0) {
        const lead = (item.accepted_responders ?? []).find((responder) => responder.assignment_role === 'primary');
        notify(
          'info',
          `${lead?.name ?? 'A responder'} is now primary for ${emergencyTypeLabel(item.emergency_type).toLowerCase()} #${item.id}. You can still accept as backup.`,
        );
      }
    }
  }, [feed, incoming, notify]);

  useEffect(() => {
    primarySeen.current = new Map();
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
  const firstName = current?.name?.replace(/^(dr\.?\s+)/i, '').split(/\s+/)[0] ?? '';
  const activeMissions = missions.filter((item) => item.status !== 'resolved');

  const header = current && (
    <header className="glass sticky top-0 z-[1050] lg:bg-transparent lg:backdrop-blur-none">
      <div className="mx-auto flex h-[4.5rem] max-w-7xl items-center gap-2 px-4 sm:px-6">
        <button
          type="button"
          onClick={() => setAccountOpen(true)}
          aria-haspopup="dialog"
          className="flex min-w-0 items-center gap-2.5 rounded-[1.1rem] bg-surface py-1 pl-1 pr-3 text-left shadow-card transition hover:shadow-float"
        >
          <Avatar name={current.name} size={38} />
          <span className="hidden min-w-0 sm:block">
            <span className="block max-w-36 truncate text-sm font-medium leading-tight">{current.name}</span>
            <span className="block text-xs text-ink-3">{current.role}</span>
          </span>
          <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-ink-3" />
        </button>
        <div className="ml-auto flex items-center gap-2">
          {needsAttention && (
            <button
              type="button"
              onClick={() => setReadinessOpen(true)}
              className="flex h-11 items-center gap-1.5 rounded-[1rem] bg-sand-200 px-3.5 text-sm font-medium text-ink"
              aria-label={`${readiness.problems.length} thing${readiness.problems.length === 1 ? '' : 's'} to check so alerts reach you`}
            >
              <TriangleAlert size={16} aria-hidden="true" />
              <span className="hidden min-[400px]:inline">Check alerts</span>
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
      <div className="flex items-center gap-3 py-24" role="status">
        <Spinner size={24} className="text-ink-2" />
        <span className="text-lg font-medium">Loading your dashboard…</span>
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
      <div className="grid items-center gap-10 md:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <StackTitle lines={['No verified', 'responders yet']} size="xl" />
          <p className="mt-4 max-w-sm text-ink-2">Register as a responder. Once an admin verifies you, you can go online here.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/responder/register" className="btn btn-dark btn-lg">
              <UserPlus size={19} aria-hidden="true" />
              Join as a responder
            </Link>
            <Link to="/admin" className="btn btn-light btn-lg">
              Open admin review
            </Link>
          </div>
        </div>
        <Stage className="w-72">
          <Pin3D className="w-36 animate-float" />
        </Stage>
      </div>
    );
  } else if (!current.verified) {
    const rejected = current.verification_status === 'rejected';
    simpleBody = (
      <div className="grid items-start gap-10 md:grid-cols-[minmax(0,1fr)_22rem]">
        <div>
          <StackTitle lines={rejected ? ['Registration', 'not approved'] : ['Almost', 'there']} size="xl" />
          <p className="mt-4 max-w-sm text-ink-2">
            {rejected
              ? "Your registration wasn't approved. You can't go online or receive alerts."
              : 'An admin must verify your document before you can go online and receive alerts.'}
          </p>
          {!rejected && <BigStat value={2} unit="/3" label="Admin reviews your document" className="mt-9" />}
        </div>
        {rejected ? (
          <GlassCard icon={Ban} title="Not approved" subtitle="Decisions are final in this prototype." />
        ) : (
          <Tray title={['Your', 'progress']} titleId="verify-progress-title">
            <ol className="space-y-4">
              <TimelineRow top="Step" big="1">
                <p className="flex items-center gap-2 font-medium">
                  <Check size={17} strokeWidth={3} aria-hidden="true" className="text-mint-700" />
                  Registration submitted
                </p>
              </TimelineRow>
              <TimelineRow top="Step" big="2">
                <p className="flex items-center gap-2 font-medium" aria-current="step">
                  <Clock3 size={17} aria-hidden="true" className="text-warn-700" />
                  Admin reviews your document
                </p>
              </TimelineRow>
              <TimelineRow top="Step" big="3">
                <p className="text-ink-3">Go online and receive alerts</p>
              </TimelineRow>
            </ol>
          </Tray>
        )}
      </div>
    );
  }

  // ---------- the hero: what matters most right now ----------
  const missionProps = {
    myId: currentId,
    myName: current?.name,
    now,
    onMap: (target) => setMapItemId(target.id),
    onAmbulance: (target) => setConfirm({ kind: 'ambulance', item: target }),
    onHandled: (target) => setConfirm({ kind: 'handled', item: target }),
    onCannot: (target) => setConfirm({ kind: 'cannot', item: target }),
  };
  const resolvedMissions = missions.filter((item) => item.status === 'resolved');

  let hero;
  if (online) {
    hero = (
      <GlassCard
        icon={Radio}
        metaLabel="Within"
        metaValue={
          <>
            2<span className="ml-1 text-xl text-white/60">km</span>
          </>
        }
        title="Listening for emergencies"
        subtitle={connected ? `Live${lastSync ? ` · checked ${formatISTTime(lastSync)}` : ''}` : 'Reconnecting…'}
        footerLabel={wakeHeld ? 'Screen stays on while online' : readiness.pushReady ? 'Alerts reach you with the screen off' : 'Keep this screen on'}
        footer={<ProgressDiscs done={connected ? 4 : 1} total={4} />}
        corner={
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/12">
            <span className={`h-3 w-3 rounded-full ${connected ? 'animate-beacon bg-mint-400' : 'bg-warn-200'}`} />
          </span>
        }
      />
    );
  } else {
    hero = (
      <GlassCard icon={Power} title="You're offline" subtitle="Go online to share your location and get emergency alerts near you.">
        <button type="button" className="btn btn-sand w-full" onClick={goOnline} disabled={toggling}>
          {toggling ? <Spinner size={18} /> : <Power size={18} aria-hidden="true" />}
          Go online
        </button>
      </GlassCard>
    );
  }

  const statValue = !online || !feed ? '–' : activeMissions.length > 0 ? activeMissions.length : incoming.length;
  const statLabel = !online ? 'Offline: no alerts' : activeMissions.length > 0 ? 'Emergency you are responding to' : 'New alerts near you';
  const recent = impact?.recent ?? [];

  const body = (
    <div className="mx-auto grid max-w-7xl gap-10 px-4 pb-16 pt-2 sm:px-6 xl:grid-cols-[minmax(0,1fr)_25rem]">
      <div className="min-w-0 space-y-10">
        {(online && locationIssue) || (online && feed && feed.location_status !== 'fresh' && feed.message) ? (
          <div className="space-y-3 lg:max-w-2xl">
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
          </div>
        ) : null}

        <div className="grid gap-8 md:grid-cols-[17rem_minmax(0,1fr)] md:items-start">
          {/* Greeting, the one big number, and the keys */}
          <div>
            <StackTitle lines={['Hello,', firstName || 'responder']} size="xl" />
            <p className="mt-4 flex items-center gap-2 text-sm text-ink-2">
              <span className={`h-2 w-2 rounded-full ${online ? (connected ? 'bg-mint-500' : 'bg-warn-700') : 'bg-line-strong'}`} aria-hidden="true" />
              {online ? (connected ? 'Online · within 2 km of you' : 'Reconnecting…') : 'Offline'}
            </p>
            <BigStat value={statValue} label={statLabel} className="mt-9" />
            <div className="mt-9 flex flex-wrap gap-4 md:max-w-[11.5rem]">
              <KeyButton
                icon={Power}
                label={online ? 'Go offline' : 'Go online'}
                onClick={() => (online ? goOffline() : goOnline())}
                tone={online ? 'light' : 'dark'}
                busy={toggling}
              />
              <KeyButton icon={HandHeart} label="Your impact" onClick={() => setImpactOpen(true)} tone="red" />
              <KeyButton icon={BellRing} label="Alert check" onClick={() => setReadinessOpen(true)} active={needsAttention} />
              <KeyButton icon={UserRound} label="Account" onClick={() => setAccountOpen(true)} />
            </div>
          </div>

          {online && activeMissions.length > 0 ? (
            /* Responding: the mission details, your role and the few things you can do */
            <section aria-label="You are responding" className="space-y-10 pt-2">
              {activeMissions.map((item) => (
                <MissionPanel key={item.id} item={item} busyAction={busy[item.id]} {...missionProps} />
              ))}
            </section>
          ) : (
            /* Waiting: the straight glass card beside the pin on its stage */
            <div className="@container pt-2">
              <div className="flex flex-col items-center gap-6 @lg:flex-row @lg:items-end @lg:justify-between">
                <div className="w-full max-w-[21rem] @lg:min-w-[17rem] @lg:flex-1">{hero}</div>
                <Stage pulse={online} tone={online ? 'green' : 'red'} className="w-60 shrink-0">
                  <Pin3D tone={online ? 'green' : 'red'} className={`w-36 animate-float @lg:w-40 ${online ? '' : 'opacity-70 grayscale'}`} />
                </Stage>
              </div>
            </div>
          )}
        </div>

        {online && feedState === 'loading' && !feed && (
          <div className="flex items-center gap-3" role="status">
            <Spinner size={20} className="text-ink-2" />
            <span className="font-medium">Checking for nearby alerts…</span>
          </div>
        )}
        {online && feedState === 'error' && !feed && (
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
        )}

        {online && resolvedMissions.length > 0 && (
          <div className="space-y-3 lg:max-w-2xl">
            {resolvedMissions.map((item) => (
              <MissionPanel key={item.id} item={item} busyAction={busy[item.id]} {...missionProps} />
            ))}
          </div>
        )}

        {online && incoming.length > 0 && (
          <CardRow
            title={['New', 'alerts']}
            titleId="new-alerts-title"
            itemClassName="w-[17.5rem]"
            action={
              <span className="flex items-center gap-1.5 rounded-full bg-urgent-600 px-3 py-1.5 text-xs font-semibold text-white tnum">
                <span className="h-1.5 w-1.5 animate-beacon rounded-full bg-white" aria-hidden="true" />
                {incoming.length} new
              </span>
            }
          >
            {incoming.map((item) => (
              <AlertCard key={item.id} item={item} online={online} busyAction={busy[item.id]} now={now} onAccept={accept} onDecline={decline} />
            ))}
          </CardRow>
        )}

        {online && feedState === 'error' && feed && (
          <p className="text-sm font-medium text-warn-700" role="status">
            Couldn't refresh just now. Showing the last update.
          </p>
        )}

        {online && declined.length > 0 && (
          <details className="group">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-2 rounded-full bg-surface px-4 py-2 text-sm font-medium text-ink-2 shadow-card hover:text-ink [&::-webkit-details-marker]:hidden">
              <ChevronDown size={16} aria-hidden="true" className="transition-transform group-open:rotate-180" />
              Declined <span className="tnum">({declined.length})</span>
            </summary>
            <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {declined.map((item) => (
                <li key={item.id}>
                  <AlertCard item={item} online={online} busyAction={busy[item.id]} now={now} onAccept={accept} onDecline={decline} />
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <Tray title={['Your', 'shift']} titleId="shift-title" className="xl:sticky xl:top-6 xl:self-start">
        <div className="space-y-3">
          <CoverageCard online={online} location={myLocation} connected={connected} />
          <ReadinessCard online={online} readiness={readiness} onOpen={() => setReadinessOpen(true)} />
        </div>
        <div className="mt-7 flex items-end justify-between px-2">
          <p className="text-lg font-medium tracking-[-0.02em]">Recent responses</p>
          <button type="button" onClick={() => setImpactOpen(true)} className="text-sm text-ink-2 underline-offset-2 hover:underline">
            See all
          </button>
        </div>
        {recent.length === 0 ? (
          <p className="mt-3 rounded-[1.5rem] bg-white/70 p-4 text-sm text-ink-3">Your responses will appear here.</p>
        ) : (
          <ol className="mt-4 space-y-4">
            {recent.slice(0, 3).map((entry) => {
              const Icon = emergencyTypeIcon(entry.emergency_type);
              const { day, month } = shortDate(entry.at);
              return (
                <TimelineRow key={entry.emergency_id} top={month} big={day}>
                  <div className="flex items-center gap-3">
                    <IconTile icon={Icon} tone={entry.outcome === 'resolved' ? 'mint' : 'red'} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium leading-tight">{emergencyTypeLabel(entry.emergency_type)}</p>
                      <p className="text-xs text-ink-3">{entry.outcome === 'resolved' ? 'Handled' : 'Responded'}</p>
                    </div>
                    {entry.role && <RoleBadge role={entry.role} size="sm" short />}
                  </div>
                </TimelineRow>
              );
            })}
          </ol>
        )}
      </Tray>
    </div>
  );

  const confirmItem = confirm?.item ?? null;
  const confirmBusy = Boolean(confirmItem && busy[confirmItem.id]);

  return (
    <AppShell bare>
      {simpleBody ? (
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex h-[4.5rem] items-center">
            <p className="text-sm text-ink-3">{current ? current.name : 'Responder'}</p>
            <HelpIconButton className="icon-btn-float ml-auto lg:hidden" />
          </div>
          <h1 className="sr-only">Responder dashboard</h1>
          <div className="pt-4">{simpleBody}</div>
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
