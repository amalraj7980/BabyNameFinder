import {PremiumService} from '../billing';
import {applyPurchaseResult, premiumStore} from '../store/premiumStore';

let inFlight = null;

export function restoreResultMessage(result) {
  switch (result?.status) {
    case 'restored':
    case 'success':
      return {ok: true, text: 'Your Pro access has been restored.'};
    case 'empty':
      return {ok: false, text: 'No purchases found to restore.'};
    case 'pending':
      return {
        ok: false,
        text: 'Your purchase is still pending. Pro unlocks after payment completes.',
      };
    case 'other_account':
      return {
        ok: false,
        text: 'This purchase belongs to another account.',
      };
    case 'verification_unavailable':
      return {
        ok: false,
        text: 'Could not verify purchases right now. Please try again shortly.',
      };
    default:
      if (result?.code === 'expired') {
        return {ok: false, text: 'This subscription has expired.'};
      }
      if (result?.code === 'revoked') {
        return {ok: false, text: 'This purchase was refunded or revoked.'};
      }
      return {
        ok: false,
        text: result?.message || 'Could not restore purchases. Please try again.',
      };
  }
}

/**
 * Re-verifies purchases already on the Play account. Never starts a new payment.
 * Concurrent callers share one attempt.
 */
export function recoverOwnedPurchase() {
  if (inFlight) {
    return inFlight;
  }
  inFlight = (async () => {
    premiumStore.setPurchasing(false);
    premiumStore.setRestoring(true);
    premiumStore.setError(null);
    try {
      const result = await PremiumService.restore();
      applyPurchaseResult(result);
      return result;
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Could not restore purchases. Please try again.';
      premiumStore.setError(message);
      return {status: 'failed', message};
    } finally {
      premiumStore.setRestoring(false);
      inFlight = null;
    }
  })();
  return inFlight;
}
