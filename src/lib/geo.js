/** Real coordinates only: null/undefined/'' must never turn into 0,0. */
export function hasCoords(latitude, longitude) {
  const valid = (value) =>
    value !== null && value !== undefined && value !== '' && typeof value !== 'boolean' && Number.isFinite(Number(value));
  return valid(latitude) && valid(longitude);
}

export const isSecureContextAvailable = () => typeof window !== 'undefined' && window.isSecureContext === true;

class GeoError extends Error {
  constructor(kind, message) {
    super(message || kind);
    this.kind = kind;
  }
}

const KIND_BY_CODE = { 1: 'denied', 2: 'unavailable', 3: 'timeout' };

function requestPosition(options) {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
          timestamp: position.timestamp,
        }),
      (error) => reject(new GeoError(KIND_BY_CODE[error?.code] || 'unavailable', error?.message)),
      options,
    );
  });
}

function assertGeolocationAvailable() {
  if (!isSecureContextAvailable()) throw new GeoError('insecure');
  if (typeof navigator === 'undefined' || !navigator.geolocation) throw new GeoError('unsupported');
}

/**
 * Bystander location: high accuracy first (30 s, max age 60 s); if that is unavailable or times out,
 * retry with low accuracy (15 s, max age 5 min).
 */
export async function locateBystander() {
  assertGeolocationAvailable();
  try {
    return await requestPosition({ enableHighAccuracy: true, timeout: 30000, maximumAge: 60000 });
  } catch (error) {
    if (error.kind === 'unavailable' || error.kind === 'timeout') {
      return requestPosition({ enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 });
    }
    throw error;
  }
}

/** Responder location: high accuracy, 20 s timeout, max age 60 s. */
export async function locateResponder() {
  assertGeolocationAvailable();
  return requestPosition({ enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
}

export function geoErrorKind(error) {
  return error?.kind || 'unavailable';
}

export function formatCoord(value, decimals = 5) {
  return Number(value).toFixed(decimals);
}

export function googleMapsDirectionsUrl(latitude, longitude) {
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
}
