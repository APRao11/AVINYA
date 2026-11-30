import { useCallback, useEffect, useId, useState } from 'react';
import { BatteryWarning, BellRing, Check, LocateFixed, Smartphone, SunMedium, TriangleAlert, X } from 'lucide-react';
import { Sheet, Spinner } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { unlockAudio, wakeLockSupported } from '../../lib/alerts.js';
import {
  currentSubscription,
  enablePush,
  isIos,
  isStandalone,
  notificationPermission,
  pushSupported,
  sendTestPush,
} from '../../lib/push.js';

/**
 * What the browser needs for emergency alerts to reach this phone: notification permission, a push
 * subscription, location, and a screen that stays awake. Re-checked whenever the page comes back to the front.
 */
export function useAlertReadiness({ responderId, online, locationIssue, wakeHeld }) {
  const [permission, setPermission] = useState(() => notificationPermission());
  const [subscribed, setSubscribed] = useState(false);
  const [serverPush, setServerPush] = useState(null); // null = unknown
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState(null);

  const refresh = useCallback(async () => {
    setPermission(notificationPermission());
    setSubscribed(Boolean(await currentSubscription()));
  }, []);

  useEffect(() => {
    refresh();
    api('/api/push/config')
      .then((config) => setServerPush(Boolean(config.enabled)))
      .catch(() => setServerPush(null));
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  /** Must be called from a tap. */
  const enable = useCallback(async () => {
    if (!responderId) return { ok: false, reason: 'failed' };
    unlockAudio();
    setWorking(true);
    const result = await enablePush(responderId);
    await refresh();
    setWorking(false);
    return result;
  }, [responderId, refresh]);

  const test = useCallback(async () => {
    setWorking(true);
    setMessage(null);
    try {
      const { sent } = await sendTestPush(responderId);
      setMessage(sent > 0 ? 'Test sent. You should see and hear it in a moment.' : 'The test could not be delivered. Try turning alerts off and on again.');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setWorking(false);
    }
  }, [responderId]);

  const supported = pushSupported();
  const needsInstall = isIos() && !isStandalone();
  const pushReady = supported && permission === 'granted' && subscribed;

  const items = [];
  items.push(
    permission === 'granted'
      ? { key: 'notifications', icon: BellRing, ok: true, title: 'Notifications allowed' }
      : permission === 'denied'
        ? {
            key: 'notifications',
            icon: BellRing,
            ok: false,
            title: 'Notifications are blocked',
            hint: "Allow notifications for this site in your browser's settings, then come back.",
          }
        : {
            key: 'notifications',
            icon: BellRing,
            ok: false,
            title: 'Allow notifications',
            hint: supported ? 'So an emergency can reach you with sound and vibration, even when this page is closed.' : "This browser can't show alerts when closed. Keep this screen open.",
            action: supported ? 'allow' : null,
          },
  );
  if (supported && permission === 'granted') {
    items.push(
      subscribed
        ? { key: 'push', icon: Smartphone, ok: true, title: 'Alerts reach this phone when closed' }
        : serverPush === false
          ? { key: 'push', icon: Smartphone, ok: false, title: 'Closed-app alerts are off on this server', hint: 'The page still alerts you while it is open.' }
          : { key: 'push', icon: Smartphone, ok: false, title: 'Turn on closed-app alerts', hint: 'Registers this phone to be alerted.', action: 'allow' },
    );
  }
  if (needsInstall) {
    items.push({
      key: 'install',
      icon: Smartphone,
      ok: false,
      title: 'Add AVINYA to your Home Screen',
      hint: 'On iPhone, alerts only work for the installed app. Tap Share, then "Add to Home Screen", and open AVINYA from there.',
    });
  }
  items.push(
    locationIssue
      ? { key: 'location', icon: LocateFixed, ok: false, title: 'Location needs attention', hint: 'Allow precise location for this site. We use it to find emergencies near you.' }
      : { key: 'location', icon: LocateFixed, ok: true, title: 'Location is on' },
  );
  items.push(
    wakeHeld
      ? { key: 'screen', icon: SunMedium, ok: true, title: 'Screen stays on while you are online' }
      : {
          key: 'screen',
          icon: SunMedium,
          ok: pushReady,
          title: pushReady ? 'Screen can turn off' : 'Keep this screen on',
          hint: pushReady
            ? 'Notifications will still reach you.'
            : `${wakeLockSupported() ? 'We try to keep it on for you.' : 'Your browser cannot do this for you.'} Phones stop checking for alerts when the screen is off.`,
        },
  );
  items.push({ key: 'battery', icon: BatteryWarning, ok: null, title: 'Turn off battery saver', hint: 'Battery saver can delay or block alerts.' });

  const problems = items.filter((item) => item.ok === false);
  return { items, problems, permission, subscribed, pushReady, working, message, enable, test, refresh, online };
}

export default function ReadinessSheet({ open, onClose, readiness }) {
  const titleId = useId();
  const { items, problems, working, message, enable, test, pushReady } = readiness;
  return (
    <Sheet open={open} onClose={onClose} labelledBy={titleId}>
      <div className="p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-[1.15rem] ${problems.length ? 'bg-sand-100 text-warn-700' : 'bg-mint-50 text-mint-700'}`}>
            {problems.length ? <TriangleAlert size={24} aria-hidden="true" /> : <Check size={24} strokeWidth={3} aria-hidden="true" />}
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-2xl font-medium leading-tight tracking-[-0.035em]">
              {problems.length ? 'Make sure alerts reach you' : "You're ready for alerts"}
            </h2>
            <p className="text-sm text-ink-3">
              {problems.length ? `${problems.length} thing${problems.length === 1 ? '' : 's'} to check` : 'Everything we can check looks good.'}
            </p>
          </div>
          <button type="button" className="icon-btn icon-btn-float" onClick={onClose} aria-label="Close">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <ul className="mt-5 space-y-2">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.key} className="flex items-start gap-3 rounded-[1.4rem] bg-subtle p-3">
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[0.9rem] bg-white ${
                    item.ok === true ? 'text-mint-700' : item.ok === false ? 'text-warn-700' : 'text-ink-3'
                  }`}
                >
                  <Icon size={18} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-snug">
                    {item.title}
                    <span className="sr-only">{item.ok === true ? ' (ok)' : item.ok === false ? ' (needs attention)' : ''}</span>
                  </p>
                  {item.hint && <p className="mt-0.5 text-sm text-ink-3">{item.hint}</p>}
                  {item.action === 'allow' && (
                    <button type="button" className="btn btn-dark btn-sm mt-2" onClick={enable} disabled={working}>
                      {working && <Spinner size={15} />}
                      Turn on
                    </button>
                  )}
                </div>
                {item.ok === true && <Check size={18} aria-hidden="true" className="mt-2 shrink-0 text-mint-700" />}
              </li>
            );
          })}
        </ul>

        {message && (
          <p className="mt-2 rounded-xl bg-subtle p-3 text-sm font-semibold" role="status">
            {message}
          </p>
        )}
        <div className="mt-4 flex flex-col gap-2.5">
          {pushReady && (
            <button type="button" className="btn btn-soft" onClick={test} disabled={working}>
              {working ? <Spinner size={18} /> : <BellRing size={18} aria-hidden="true" />}
              Send a test alert
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </Sheet>
  );
}
