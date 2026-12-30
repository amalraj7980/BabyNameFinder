function errorText(error: unknown): string {
  const parts: string[] = [];
  const visit = (value: unknown, depth: number) => {
    if (depth > 5 || value == null) {
      return;
    }
    if (typeof value === 'string' || typeof value === 'number') {
      parts.push(String(value));
      return;
    }
    if (typeof value !== 'object') {
      return;
    }
    if (value instanceof Error) {
      parts.push(value.message);
    }
    for (const key of Object.keys(value as object)) {
      if (key === 'stack') {
        continue;
      }
      visit((value as Record<string, unknown>)[key], depth + 1);
    }
  };
  visit(error, 0);
  return parts.join(' ').toLowerCase();
}

/** Safe prefix for logs. Never returns the full purchase token. */
export function tokenPrefix(token: string | null | undefined): string {
  if (!token) {
    return 'missing';
  }
  if (token.length <= 8) {
    return `len:${token.length}`;
  }
  return `${token.slice(0, 6)}…`;
}

function errorStatus(error: unknown): number | null {
  const record = error as { code?: unknown; status?: unknown; response?: { status?: unknown } } | null;
  const value = record?.code ?? record?.status ?? record?.response?.status;
  return typeof value === 'number' ? value : null;
}

/** Throws unless Play GET confirmed ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED. */
export function requirePlayAcknowledged(
  acknowledged: boolean,
  acknowledgementState: string | number | null | undefined,
): void {
  if (!acknowledged) {
    throw new Error(
      `Play acknowledgementState is still ${String(acknowledgementState ?? 'unknown')}`,
    );
  }
}

/** Play Developer API: acknowledging a token that is already acknowledged is success. */
export function isAlreadyAcknowledgedPlayError(error: unknown): boolean {
  const text = errorText(error);
  return (
    text.includes('already acknowledged') ||
    text.includes('already been acknowledged') ||
    text.includes('alreadyacknowledged') ||
    text.includes('acknowledgement_state_acknowledged')
  );
}

/** Non-sensitive cause recorded in logs and returned with `result: 'unavailable'`. */
export type UnavailableCause =
  | 'play_api_disabled'
  | 'play_permission'
  | 'play_quota'
  | 'play_timeout'
  | 'play_server'
  | 'firestore'
  | 'unknown';

export function classifyUnavailableError(error: unknown): UnavailableCause {
  const status = errorStatus(error);
  const text = errorText(error);
  if (
    text.includes('has not been used in project') ||
    text.includes('it is disabled') ||
    text.includes('service_disabled') ||
    text.includes('accessnotconfigured')
  ) {
    return 'play_api_disabled';
  }
  if (
    status === 401 ||
    status === 403 ||
    text.includes('permission') ||
    text.includes('insufficient') ||
    text.includes('unauthorized') ||
    text.includes('could not load the default credentials')
  ) {
    return 'play_permission';
  }
  if (status === 429 || text.includes('quota') || text.includes('rate limit')) {
    return 'play_quota';
  }
  if (text.includes('timeout') || text.includes('etimedout') || text.includes('econnreset')) {
    return 'play_timeout';
  }
  if (status != null && status >= 500) {
    return 'play_server';
  }
  if (text.includes('firestore') || text.includes('aborted') || text.includes('deadline_exceeded')) {
    return 'firestore';
  }
  return 'unknown';
}

export function isRetryableAckError(error: unknown): boolean {
  if (isAlreadyAcknowledgedPlayError(error)) {
    return false;
  }
  const cause = classifyUnavailableError(error);
  if (cause === 'play_timeout' || cause === 'play_server' || cause === 'play_quota') {
    return true;
  }
  const text = errorText(error);
  return text.includes('acknowledgementstate') || text.includes('still pending');
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

/** Backoff before each attempt. First delay 0 = try immediately. */
export const ACK_RETRY_DELAYS_MS = [0, 400, 1200];

/**
 * Acknowledges a verified purchase on Play. The purchase record and entitlement are
 * already durable, so a failed acknowledgement only returns `false` for the app to retry.
 */
export async function settleAcknowledgement(input: {
  acknowledged: boolean;
  eligible: boolean;
  acknowledge: () => Promise<void>;
  markAcknowledged: () => Promise<void>;
  onFailure: (error: unknown) => void;
  retryDelaysMs?: number[];
}): Promise<boolean> {
  if (input.acknowledged || !input.eligible) {
    return input.acknowledged;
  }
  const delays = input.retryDelaysMs ?? ACK_RETRY_DELAYS_MS;
  for (let attempt = 0; attempt < delays.length; attempt += 1) {
    const delay = delays[attempt];
    if (delay > 0) {
      await sleep(delay);
    }
    try {
      await input.acknowledge();
    } catch (error) {
      if (isAlreadyAcknowledgedPlayError(error)) {
        break;
      }
      input.onFailure(error);
      if (!isRetryableAckError(error) || attempt === delays.length - 1) {
        return false;
      }
      continue;
    }
    try {
      await input.markAcknowledged();
    } catch (error) {
      input.onFailure(error);
    }
    return true;
  }
  try {
    await input.markAcknowledged();
  } catch (error) {
    input.onFailure(error);
  }
  return true;
}
