export class HttpError extends Error {
  constructor(status, message, { code, extra } = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export const badRequest = (message, options) => new HttpError(400, message, options);
export const forbidden = (message, options) => new HttpError(403, message, options);
export const notFound = (message, options) => new HttpError(404, message, options);
export const conflict = (message, options) => new HttpError(409, message, options);

export function parsePositiveInt(value) {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

export function requireId(value, label = 'id') {
  const id = parsePositiveInt(value);
  if (!id) throw badRequest(`A valid ${label} is required.`);
  return id;
}
