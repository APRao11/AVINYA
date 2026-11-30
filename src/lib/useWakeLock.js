import { useEffect, useState } from 'react';

/**
 * Keeps the screen awake while `active` (the responder is online). Browsers release the lock when the
 * tab is hidden, so it is requested again whenever the page becomes visible.
 */
export function useWakeLock(active) {
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) {
      setHeld(false);
      return undefined;
    }
    let sentinel = null;
    let cancelled = false;

    async function acquire() {
      if (cancelled || document.visibilityState !== 'visible' || sentinel) return;
      try {
        sentinel = await navigator.wakeLock.request('screen');
        if (cancelled) {
          sentinel.release().catch(() => {});
          return;
        }
        setHeld(true);
        sentinel.addEventListener('release', () => {
          sentinel = null;
          setHeld(false);
        });
      } catch {
        setHeld(false); // battery saver or a policy refused it
      }
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') acquire();
    };
    acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      sentinel?.release().catch(() => {});
      setHeld(false);
    };
  }, [active]);

  return held;
}
