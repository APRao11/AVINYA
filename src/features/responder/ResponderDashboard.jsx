import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BadgeCheck,
  Ban,
  Check,
  ChevronDown,
  Clock3,
  Inbox,
  LocateOff,
  Power,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  UserRoundX,
} from 'lucide-react';
import AppShell from '../../components/AppShell.jsx';
import { HelpIconButton } from '../../components/Help.jsx';
import MapView from '../../components/MapView.jsx';
import { Avatar, ConfirmSheet, EmptyState, Notice, Sheet, Snackbar, Spinner, Switch, useSnackbar } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { emergencyTypeLabel } from '../../lib/emergencyTypes.js';
import { geoErrorKind, locateResponder } from '../../lib/geo.js';
import { useEmergencySocket } from '../../lib/socket.js';
import { getStoredResponderId, local, RESPONDER_KEY } from '../../lib/storage.js';
import { formatISTTime } from '../../lib/time.js';
import AlertCard, { NewAlertSheet } from './AlertCard.jsx';

const REFRESH_MS = 15000;

const LOCATION_WARNINGS = {
  unsupported: 'This browser cannot share your location. Location access is required for nearby emergency matching.',
  insecure: 'Location needs a secure (https) connection. Location access is required for nearby emergency matching.',
  denied:
    'Location access is required for nearby emergency matching. Allow location for this site in your browser settings, then refresh.',
  unavailable: "We couldn't get your current location. We'll keep trying every 15 seconds.",
  timeout: "Getting your location is taking too long. We'll keep trying every 15 seconds.",
  sync: "Your location couldn't be sent to AVINYA. We'll retry automatically.",
};

const TABS = [
  { key: 'incoming', label: 'Incoming' },
  { key: 'accepted', label: 'Accepted', srExtra: ' / Responding' },
  { key: 'declined', label: 'Declined' },
];

const EMPTY_TEXT = {
  incoming: { title: 'All quiet nearby', body: 'New alerts within your area pop up here instantly. Keep this page open.' },
  accepted: { title: 'No accepted alerts', body: 'Alerts you accept appear here with directions.' },
  declined: { title: 'Nothing declined', body: 'Alerts you decline stay here in case you change your mind.' },
};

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

/** Dark "radar" panel shown instead of the map while offline, with the big Go online button. */
function OfflinePanel({ onGoOnline, busy }) {
  return (
    <div className="relative flex h-full flex-col items-center justify-center overflow-hidden bg-navy-800 px-6 text-center text-white">
      {[300, 220, 140].map((size) => (
        <span
          key={size}
          aria-hidden="true"
          className="absolute rounded-full border border-mint-400/25"
          style={{ width: size, height: size, top: '50%', left: '50%', transform: 'translate(-50%, -58%)' }}
        />
      ))}
      <button
        type="button"
        onClick={onGoOnline}
        disabled={busy}
        className="relative flex h-28 w-28 flex-col items-center justify-center rounded-full bg-mint-400 text-navy-900 shadow-float ring-8 ring-mint-400/20 transition-transform active:scale-95 disabled:opacity-70"
      >
        {busy ? <Spinner size={30} /> : <Power size={30} strokeWidth={2.5} aria-hidden="true" />}
        <span className="mt-1 text-sm font-extrabold">Go online</span>
      </button>
      <p className="relative mt-5 font-bold">You're offline</p>
      <p className="relative mt-0.5 max-w-xs text-sm text-navy-200">Go online to share your location and receive emergency alerts near you.</p>
    </div>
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
              <dd className="font-bold">{current.qualification}</dd>
            </div>
            <div className="rounded-2xl bg-subtle p-3">
              <dt className="text-xs font-semibold text-ink-3">Institution</dt>
              <dd className="font-bold">{current.institution}</dd>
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
                        <span className="block truncate font-bold">{responder.name}</span>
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
  const [tab, setTab] = useState('incoming');
  const [busy, setBusy] = useState({});
  const [handledTarget, setHandledTarget] = useState(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [popupId, setPopupId] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const { snack, show: notify, hide: hideSnack } = useSnackbar();

  const currentIdRef = useRef(null);
  currentIdRef.current = currentId;
  const syncState = useRef({ running: false, again: false });
  const skipImmediateSync = useRef(false);
  const socketDebounce = useRef(null);
  const seenAlerts = useRef(new Set());
  const tabRefs = useRef({});

  const current = responders.find((responder) => responder.id === currentId) ?? null;
  const verifiedResponders = responders.filter((responder) => responder.verified);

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

  // ---------- alerts ----------
  const loadFeed = useCallback(
    async (responderId, coords) => {
      setFeedState((state) => (state === 'ready' ? 'ready' : 'loading'));
      const params = new URLSearchParams({ responder_id: String(responderId) });
      if (coords) {
        params.set('latitude', String(coords.latitude));
        params.set('longitude', String(coords.longitude));
      }
      try {
        const data = await api(`/api/responder/emergencies?${params}`);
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

  /** Get GPS, send it to the server, then re-fetch alerts. Overlapping calls are coalesced. */
  const syncAndLoad = useCallback(async () => {
    const responderId = currentIdRef.current;
    if (!responderId) return;
    if (syncState.current.running) {
      syncState.current.again = true;
      return;
    }
    syncState.current.running = true;
    try {
      let coords = null;
      try {
        coords = await locateResponder();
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
      if (responderId === currentIdRef.current) await loadFeed(responderId, coords);
    } finally {
      syncState.current.running = false;
      if (syncState.current.again) {
        syncState.current.again = false;
        syncAndLoad();
      }
    }
  }, [loadFeed]);

  // Every 15 s while online: GPS → PATCH location → re-fetch.
  useEffect(() => {
    if (!online || !currentId) return undefined;
    if (skipImmediateSync.current) skipImmediateSync.current = false;
    else syncAndLoad();
    const timer = setInterval(syncAndLoad, REFRESH_MS);
    return () => clearInterval(timer);
  }, [online, currentId, syncAndLoad]);

  useEmergencySocket({
    joinEvent: 'joinResponder',
    leaveEvent: 'leaveResponder',
    id: currentId,
    enabled: online,
    onUpdate: (payload) => {
      if (payload?.reason === 'resolved') {
        notify('info', `${payload.handled_by_type || 'Someone'} said emergency #${payload.emergencyId} was handled.`);
      }
      clearTimeout(socketDebounce.current);
      socketDebounce.current = setTimeout(syncAndLoad, 250);
    },
  });

  useEffect(() => () => clearTimeout(socketDebounce.current), []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  // ---------- online / offline ----------
  async function goOnline() {
    const responderId = currentId;
    setToggling(true);
    let coords = null;
    try {
      coords = await locateResponder();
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
    } catch (error) {
      notify('error', error.message);
      setToggling(false);
      return;
    }
    skipImmediateSync.current = true;
    setOnline(true);
    setToggling(false);
    notify('ok', "You're online. Nearby alerts will appear here.");
    await loadFeed(responderId, coords);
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
    setTab('incoming');
    setLocationIssue(null);
    setMyLocation(null);
    setPopupId(null);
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
      setTab('accepted');
      await loadFeed(currentId, null);
    } catch (error) {
      notify('error', error.message);
      if (error.status === 403) syncAndLoad();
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
      await loadFeed(currentId, null);
    } catch (error) {
      notify('error', error.message);
    } finally {
      setItemBusy(item.id, null);
    }
  }

  async function markHandled() {
    const item = handledTarget;
    if (!item) return;
    setItemBusy(item.id, 'handled');
    try {
      await api(`/api/emergencies/${item.id}/handled`, { method: 'PATCH', body: { responder_id: currentId } });
      notify('ok', `Emergency #${item.id} marked as handled. The caller and other responders were notified.`);
      await loadFeed(currentId, null);
    } catch (error) {
      notify('error', error.message);
    } finally {
      setItemBusy(item.id, null);
      setHandledTarget(null);
    }
  }

  // ---------- derived lists ----------
  const items = useMemo(() => feed?.emergencies ?? [], [feed]);
  const lists = useMemo(
    () => ({
      incoming: items.filter((item) => item.responder_status === 'incoming'),
      accepted: items.filter((item) => item.responder_status === 'accepted'),
      declined: items.filter((item) => item.responder_status === 'rejected'),
    }),
    [items],
  );
  const unresolvedIncoming = lists.incoming.filter((item) => item.status !== 'resolved').length;
  const shown = lists[tab];

  // Pop up the newest unseen alert that nobody has taken yet.
  useEffect(() => {
    if (!online || !feed) return;
    const fresh = lists.incoming.filter(
      (item) => item.status !== 'resolved' && item.accepted_count === 0 && !seenAlerts.current.has(item.id),
    );
    lists.incoming.forEach((item) => seenAlerts.current.add(item.id));
    if (fresh.length) setPopupId((currentPopup) => currentPopup ?? fresh[0].id);
  }, [feed, online, lists]);

  const popupItem = popupId ? items.find((item) => item.id === popupId) : null;
  useEffect(() => {
    if (popupId && (!popupItem || popupItem.responder_status !== 'incoming' || popupItem.status === 'resolved')) {
      setPopupId(null);
    }
  }, [popupId, popupItem]);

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

  function onTabKeyDown(event) {
    const index = TABS.findIndex((item) => item.key === tab);
    let next = null;
    if (event.key === 'ArrowRight') next = TABS[(index + 1) % TABS.length];
    if (event.key === 'ArrowLeft') next = TABS[(index - 1 + TABS.length) % TABS.length];
    if (event.key === 'Home') next = TABS[0];
    if (event.key === 'End') next = TABS[TABS.length - 1];
    if (next) {
      event.preventDefault();
      setTab(next.key);
      tabRefs.current[next.key]?.focus();
    }
  }

  const mapMarkers = [
    ...shown.map((item) => ({
      id: item.id,
      kind: 'alert',
      lat: item.latitude,
      lng: item.longitude,
      title: `${emergencyTypeLabel(item.emergency_type)} #${item.id}`,
      popup: `${emergencyTypeLabel(item.emergency_type)} #${item.id} · ${Number(item.distance_km).toFixed(1)} km`,
    })),
    ...(myLocation ? [{ id: 'me', kind: 'self', lat: myLocation.latitude, lng: myLocation.longitude, title: 'You' }] : []),
  ];

  // ---------- render helpers ----------
  const header = current && (
    <div className="flex h-16 items-center gap-2 px-3">
      <button
        type="button"
        onClick={() => setAccountOpen(true)}
        aria-haspopup="dialog"
        className="flex min-w-0 items-center gap-2.5 rounded-full py-1 pl-1 pr-3 text-left hover:bg-navy-50"
      >
        <Avatar name={current.name} size={40} />
        <span className="min-w-0">
          <span className="block truncate font-extrabold leading-tight">{current.name}</span>
          <span className="flex items-center gap-1.5 text-xs text-ink-3">
            {current.role}
            {current.verified && <BadgeCheck size={14} aria-label="Verified" className="text-mint-700" />}
          </span>
        </span>
        <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-ink-3" />
      </button>
      <HelpIconButton className="ml-auto lg:hidden" />
    </div>
  );

  const mapArea = online ? (
    <MapView
      height="100%"
      rounded="rounded-none"
      label="Map of alerts in the current list"
      markers={mapMarkers}
      bottomInset={24}
      emptyText="Getting your location…"
      overlay={
        <span className="chip chip-float">
          <span className="h-2 w-2 rounded-full bg-mint-500" aria-hidden="true" />
          Online
          <span className="font-semibold text-ink-3 tnum">
            · {unresolvedIncoming} new {unresolvedIncoming === 1 ? 'alert' : 'alerts'}
          </span>
        </span>
      }
    />
  ) : (
    <OfflinePanel onGoOnline={goOnline} busy={toggling} />
  );

  const listSection = (
    <section aria-labelledby="alerts-title" className="mt-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="alerts-title" className="section-title">
          Alerts
        </h2>
        <button
          type="button"
          className="btn btn-soft btn-sm"
          onClick={syncAndLoad}
          disabled={!online || feedState === 'loading'}
          aria-label="Refresh alerts"
        >
          <RefreshCw size={15} aria-hidden="true" className={feedState === 'loading' ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      <div role="tablist" aria-label="Alert lists" className="flex gap-1 rounded-full bg-navy-50 p-1" onKeyDown={onTabKeyDown}>
        {TABS.map((item) => {
          const selected = tab === item.key;
          const count = lists[item.key].length;
          return (
            <button
              key={item.key}
              ref={(element) => {
                tabRefs.current[item.key] = element;
              }}
              type="button"
              role="tab"
              id={`tab-${item.key}`}
              aria-selected={selected}
              aria-controls={`panel-${item.key}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setTab(item.key)}
              className={`flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-bold transition ${
                selected ? 'bg-surface text-ink shadow-card' : 'text-ink-3 hover:text-ink'
              }`}
            >
              {item.label}
              {item.srExtra && <span className="sr-only">{item.srExtra}</span>}
              <span
                className={`min-w-5 rounded-full px-1.5 text-center text-xs leading-5 tnum ${
                  item.key === 'incoming' && unresolvedIncoming > 0 ? 'bg-urgent-600 text-white' : selected ? 'bg-navy-100 text-navy-800' : 'bg-navy-100/70'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="mt-4" tabIndex={0}>
        {!online ? (
          <EmptyState icon={Power} title="You're offline">
            Go online to share your location and receive emergency alerts near you.
          </EmptyState>
        ) : feedState === 'loading' && !feed ? (
          <div className="flex items-center justify-center gap-3 py-14" role="status">
            <Spinner size={22} className="text-navy-700" />
            <span className="font-bold">Checking for nearby alerts…</span>
          </div>
        ) : feedState === 'error' && !feed ? (
          <Notice
            tone="error"
            title="We couldn't load alerts"
            action={
              <button type="button" className="btn btn-light btn-sm" onClick={syncAndLoad}>
                Try again
              </button>
            }
          >
            {feedError}
          </Notice>
        ) : shown.length === 0 ? (
          <EmptyState icon={tab === 'incoming' ? ShieldCheck : Inbox} title={EMPTY_TEXT[tab].title}>
            {EMPTY_TEXT[tab].body}
          </EmptyState>
        ) : (
          <ul className="flex flex-col gap-3.5">
            {shown.map((item) => (
              <li key={item.id}>
                <AlertCard
                  item={item}
                  online={online}
                  busyAction={busy[item.id]}
                  now={now}
                  onAccept={accept}
                  onDecline={decline}
                  onHandled={setHandledTarget}
                />
              </li>
            ))}
          </ul>
        )}
        {feedState === 'error' && feed && (
          <p className="mt-3 text-sm font-semibold text-warn-700" role="status">
            Couldn't refresh just now. Showing the last update.
          </p>
        )}
      </div>
    </section>
  );

  // ---------- states without a usable account ----------
  let simpleBody = null;
  if (listState === 'loading') {
    simpleBody = (
      <div className="flex items-center justify-center gap-3 py-24" role="status">
        <Spinner size={26} className="text-navy-700" />
        <span className="text-lg font-bold">Loading your dashboard…</span>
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
              <span className="font-bold">Registration submitted</span>
            </li>
            <li className="flex items-center gap-3" aria-current="step">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-navy-800 text-xs font-extrabold text-white ring-4 ring-navy-100">2</span>
              <span className="font-bold">Admin reviews your document</span>
            </li>
            <li className="flex items-center gap-3 text-ink-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-line text-xs font-extrabold">3</span>
              Go online and receive alerts
            </li>
          </ol>
        )}
      </div>
    );
  }

  return (
    <AppShell bare>
      {simpleBody ? (
        <div className="mx-auto max-w-xl px-4">
          {header ?? (
            <div className="flex h-16 items-center px-1">
              <h1 className="text-xl">Responder</h1>
              <HelpIconButton className="ml-auto lg:hidden" />
            </div>
          )}
          {current && <h1 className="sr-only">Responder dashboard</h1>}
          <div className="pt-2">{simpleBody}</div>
        </div>
      ) : (
        <div className="lg:flex lg:h-dvh">
          <h1 className="sr-only">Responder dashboard</h1>
          {/* Map / offline panel */}
          <div className="relative h-[36dvh] min-h-64 lg:order-2 lg:h-dvh lg:flex-1">{mapArea}</div>

          {/* Panel */}
          <div className="relative z-[800] -mt-6 rounded-t-[1.75rem] bg-bg pb-4 lg:order-1 lg:mt-0 lg:w-[480px] lg:shrink-0 lg:overflow-y-auto lg:rounded-none lg:border-r lg:border-line">
            <div className="sheet-handle lg:hidden" aria-hidden="true" />
            {header}
            <div className="px-4">
              <section aria-label="Availability" className="card flex items-center gap-3.5 p-4">
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${online ? 'bg-mint-50 text-mint-700' : 'bg-navy-50 text-ink-3'}`}>
                  <Power size={22} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-extrabold">{online ? "You're online" : "You're offline"}</p>
                  <p className="text-xs text-ink-3 tnum">
                    {online
                      ? lastSync
                        ? `Location and alerts updated ${formatISTTime(lastSync)}`
                        : 'Getting your location…'
                      : 'Go online to receive nearby alerts.'}
                  </p>
                </div>
                <Switch
                  checked={online}
                  onChange={(next) => (next ? goOnline() : goOffline())}
                  disabled={toggling}
                  busy={toggling}
                  label="Available for alerts"
                />
              </section>

              {online && locationIssue && (
                <Notice tone="warn" icon={LocateOff} className="mt-3">
                  {LOCATION_WARNINGS[locationIssue] ?? LOCATION_WARNINGS.unavailable}
                </Notice>
              )}
              {online && feed && feed.location_status !== 'fresh' && feed.message && (
                <Notice tone="warn" icon={LocateOff} className="mt-3">
                  {feed.message}
                </Notice>
              )}

              {listSection}
            </div>
          </div>
        </div>
      )}

      <Snackbar snack={snack} onClose={hideSnack} />

      <NewAlertSheet
        item={popupItem && popupItem.responder_status === 'incoming' ? popupItem : null}
        now={now}
        busyAction={popupItem ? busy[popupItem.id] : null}
        onAccept={accept}
        onDecline={decline}
        onClose={() => setPopupId(null)}
      />

      <AccountSheet
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        current={current}
        verifiedResponders={verifiedResponders}
        onSwitch={switchResponder}
      />

      <ConfirmSheet
        open={Boolean(handledTarget)}
        icon={ShieldCheck}
        tone="mint"
        title="Mark this emergency as handled?"
        confirmLabel="Yes, it's handled"
        busy={Boolean(handledTarget && busy[handledTarget.id])}
        onConfirm={markHandled}
        onCancel={() => setHandledTarget(null)}
      >
        <p>The caller and other responders will be told the situation is handled. This can't be undone.</p>
      </ConfirmSheet>
    </AppShell>
  );
}
