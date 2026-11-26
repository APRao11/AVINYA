// SQLite's CURRENT_TIMESTAMP yields "YYYY-MM-DD HH:MM:SS" in UTC without a zone marker.
const NAIVE_TIMESTAMP = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/;

export function nowIso(nowMs = Date.now()) {
  return new Date(nowMs).toISOString();
}

/** Parses stored timestamps to epoch ms. Zone-less values are treated as UTC. */
export function parseTimestamp(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.getTime();
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = String(value).trim();
  const naive = NAIVE_TIMESTAMP.exec(text);
  const parsed = Date.parse(naive ? `${naive[1]}T${naive[2]}Z` : text);
  return Number.isNaN(parsed) ? null : parsed;
}

export function msSince(value, nowMs = Date.now()) {
  const time = parseTimestamp(value);
  return time === null ? null : nowMs - time;
}
