// Storage can throw (private mode, blocked site data). Never let that break an emergency flow.
function safe(storageName) {
  const get = () => {
    try {
      return window[storageName];
    } catch {
      return null;
    }
  };
  return {
    get(key) {
      try {
        return get()?.getItem(key) ?? null;
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        get()?.setItem(key, String(value));
      } catch {
        /* ignore */
      }
    },
    remove(key) {
      try {
        get()?.removeItem(key);
      } catch {
        /* ignore */
      }
    },
    keys() {
      try {
        const store = get();
        return store ? Array.from({ length: store.length }, (_, index) => store.key(index)).filter(Boolean) : [];
      } catch {
        return [];
      }
    },
  };
}

export const session = safe('sessionStorage');
export const local = safe('localStorage');

export const ACTIVE_EMERGENCY_KEY = 'activeEmergencyId';
export const RESPONDER_KEY = 'responderId';
export const AI_GUIDANCE_PREFIX = 'aiGuidance:';

export function getActiveEmergencyId() {
  const value = Number(session.get(ACTIVE_EMERGENCY_KEY));
  return Number.isInteger(value) && value > 0 ? value : null;
}

/** Clears the bystander's emergency session (active id and cached AI guidance). */
export function clearEmergencySession() {
  session.remove(ACTIVE_EMERGENCY_KEY);
  for (const key of session.keys()) {
    if (key.startsWith(AI_GUIDANCE_PREFIX)) session.remove(key);
  }
}

export function getStoredResponderId() {
  const value = Number(local.get(RESPONDER_KEY));
  return Number.isInteger(value) && value > 0 ? value : null;
}
