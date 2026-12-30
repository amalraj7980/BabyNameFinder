import {getCurrentUser} from '../firebase/auth';
import {ensureFirebaseSession} from '../services/auth.service';
import {billingErrorFields, billingLog, tokenPrefix} from './billingLog';
import {PURCHASE_VERIFICATION_URL, isBillingEnabled} from './config';

const REQUEST_TIMEOUT_MS = 20000;

/**
 * Server verifier. The backend authenticates the Firebase ID token, calls the
 * Play Developer API, and writes `entitlements/{uid}`.
 */
export const ServerPurchaseVerifier = {
  isConfigured: isBillingEnabled,

  async verify(input) {
    const prefix = tokenPrefix(input.purchaseToken);
    if (!isBillingEnabled()) {
      billingLog('purchase_verify_failed', {
        productId: input.productId,
        tokenPrefix: prefix,
        reason: 'backend_not_configured',
      });
      return {
        kind: 'unavailable',
        reason: 'Purchase verification backend is not configured.',
      };
    }

    await ensureFirebaseSession();
    const user = getCurrentUser();
    if (!user) {
      billingLog('purchase_verify_failed', {
        productId: input.productId,
        tokenPrefix: prefix,
        reason: 'not_signed_in',
      });
      return {kind: 'unavailable', reason: 'Not signed in.'};
    }

    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => {
      try {
        controller?.abort();
      } catch (_) {
        // ignore
      }
    }, REQUEST_TIMEOUT_MS);

    try {
      const idToken = await user.getIdToken();
      const response = await fetch(PURCHASE_VERIFICATION_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(input),
        signal: controller?.signal,
      });

      if (
        response.status >= 500 ||
        response.status === 429 ||
        response.status === 403
      ) {
        billingLog('purchase_verify_failed', {
          productId: input.productId,
          tokenPrefix: prefix,
          httpStatus: response.status,
          reason: 'verification_unavailable',
        });
        return {kind: 'unavailable', reason: 'verification_unavailable'};
      }
      const body = await response.json().catch(() => null);

      switch (body?.result) {
        case 'verified':
          return {kind: 'verified', acknowledged: Boolean(body.acknowledged)};
        case 'pending':
          return {kind: 'pending'};
        case 'other_account':
          return {kind: 'other_account'};
        case 'invalid':
          return {
            kind: 'invalid',
            reason: body.reason,
            code:
              body.code === 'expired' ||
              body.code === 'revoked' ||
              body.code === 'invalid_purchase'
                ? body.code
                : undefined,
          };
        case 'unavailable':
          billingLog('purchase_verify_failed', {
            productId: input.productId,
            tokenPrefix: prefix,
            httpStatus: response.status,
            reason: 'verification_unavailable',
          });
          return {kind: 'unavailable', reason: 'verification_unavailable'};
        default:
          billingLog('purchase_verify_failed', {
            productId: input.productId,
            tokenPrefix: prefix,
            httpStatus: response.status,
            reason: 'unexpected_response',
          });
          return {kind: 'unavailable', reason: 'verification_unavailable'};
      }
    } catch (error) {
      billingLog('purchase_verify_failed', {
        productId: input.productId,
        tokenPrefix: prefix,
        reason: 'network',
        ...billingErrorFields(error),
      });
      return {
        kind: 'unavailable',
        reason: error instanceof Error ? error.message : 'Network error',
      };
    } finally {
      clearTimeout(timer);
    }
  },
};
