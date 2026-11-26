export class ApiError extends Error {
  constructor(message, { status = 0, code, data = null, nonJson = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
    this.nonJson = nonJson;
  }
}

const NETWORK_MESSAGE = "We couldn't reach AVINYA. Check your internet connection and try again.";

function fallbackMessage(status) {
  if (status === 413) return 'The photo is too large. Please upload a smaller image.';
  if (status === 404) return "We couldn't find that. It may have ended.";
  if (status >= 500) return 'AVINYA is having trouble right now. Please try again in a moment.';
  return 'Something went wrong. Please try again.';
}

/**
 * JSON fetch helper. Throws ApiError with a human message on failure.
 * `nonJson` is set when the server responds with something other than JSON (e.g. a proxy error page).
 */
export async function api(path, { method = 'GET', body, formData, signal } = {}) {
  const init = { method, signal, headers: { Accept: 'application/json' } };
  if (formData) {
    init.body = formData;
  } else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError(NETWORK_MESSAGE, { status: 0, code: 'NETWORK' });
  }

  const contentType = response.headers.get('content-type') || '';
  let data = null;
  let nonJson = !contentType.includes('application/json');
  if (!nonJson) {
    try {
      data = await response.json();
    } catch {
      nonJson = true;
    }
  }

  if (!response.ok) {
    throw new ApiError(data?.error || data?.message || fallbackMessage(response.status), {
      status: response.status,
      code: data?.code,
      data,
      nonJson,
    });
  }
  if (nonJson) {
    throw new ApiError(fallbackMessage(502), { status: response.status, nonJson: true });
  }
  return data;
}

export const isAbort = (error) => error?.name === 'AbortError';
