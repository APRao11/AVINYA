// Server timestamps are UTC. SQLite-style "YYYY-MM-DD HH:MM:SS" strings carry no zone, so treat them as UTC.
const NAIVE_TIMESTAMP = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/;

export function parseServerTime(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.getTime();
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = String(value).trim();
  const naive = NAIVE_TIMESTAMP.exec(text);
  const parsed = Date.parse(naive ? `${naive[1]}T${naive[2]}Z` : text);
  return Number.isNaN(parsed) ? null : parsed;
}

const IST_PARTS = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

function istParts(value) {
  const time = parseServerTime(value);
  if (time === null) return null;
  return Object.fromEntries(IST_PARTS.formatToParts(new Date(time)).map((part) => [part.type, part.value]));
}

/** "24 November 2026, 9:03 PM" in Asia/Kolkata. */
export function formatIST(value) {
  const parts = istParts(value);
  if (!parts) return 'Unknown time';
  const hour = parts.hour === '0' ? '12' : parts.hour;
  return `${parts.day} ${parts.month} ${parts.year}, ${hour}:${parts.minute} ${(parts.dayPeriod || '').toUpperCase()}`;
}

/** "9:03 PM" in Asia/Kolkata. */
export function formatISTTime(value) {
  const parts = istParts(value);
  if (!parts) return '';
  const hour = parts.hour === '0' ? '12' : parts.hour;
  return `${hour}:${parts.minute} ${(parts.dayPeriod || '').toUpperCase()}`;
}

export function formatRelative(value, nowMs = Date.now()) {
  const time = parseServerTime(value);
  if (time === null) return '';
  const seconds = Math.max(0, Math.round((nowMs - time) / 1000));
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return `${hours} hr ago`;
}
