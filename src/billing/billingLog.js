/** Safe prefix for logs. Never returns the full purchase token. */
export function tokenPrefix(token) {
  if (!token) {
    return 'missing';
  }
  if (token.length <= 8) {
    return `len:${token.length}`;
  }
  return `${token.slice(0, 6)}…`;
}

const SECRET_KEYS = new Set([
  'purchasetoken',
  'purchase_token',
  'token',
  'idtoken',
  'id_token',
  'accesstoken',
  'access_token',
  'authorization',
  'developerpayload',
]);

function sanitizeValue(key, value) {
  if (SECRET_KEYS.has(String(key).replace(/[^a-z0-9]/gi, '').toLowerCase())) {
    return typeof value === 'string' ? tokenPrefix(value) : 'redacted';
  }
  return value;
}

/** Structured billing logs. Never prints full tokens, ID tokens, or credentials. */
export function billingLog(event, fields = {}) {
  const sanitized = {};
  Object.entries(fields).forEach(([key, value]) => {
    sanitized[key] = sanitizeValue(key, value);
  });
  console.info(`[billing] ${event}`, sanitized);
}

function parseErrorPayload(raw) {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const {purchaseToken: _token, token: _t, ...rest} = parsed;
      return rest;
    }
  } catch (_) {
    // not JSON
  }
  return {message: raw};
}

/** Error fields for logs, with purchase tokens stripped. */
export function billingErrorFields(error) {
  if (error == null) {
    return {message: 'unknown'};
  }
  if (typeof error === 'string') {
    return parseErrorPayload(error);
  }
  if (error instanceof Error) {
    return {
      ...parseErrorPayload(error.message),
      name: error.name,
    };
  }
  if (typeof error === 'object') {
    const parsed =
      typeof error.message === 'string' ? parseErrorPayload(error.message) : {};
    return {
      code: error.code ?? parsed.code,
      message:
        parsed.message ??
        (error.message != null ? String(error.message) : undefined),
      responseCode: error.responseCode ?? parsed.responseCode,
    };
  }
  return {message: String(error)};
}
