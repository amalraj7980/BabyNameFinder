import {useContext, useEffect} from 'react';
import {AppState} from 'react-native';

import {BillingService, PremiumService, PurchaseRepository} from '../billing';
import {billingErrorFields, billingLog} from '../billing/billingLog';
import {isAlreadyOwnedBillingError} from '../billing/purchasePolicy';
import {AppContext} from '../context/AppContext';
import {onAuthStateChanged} from '../firebase/auth';
import {ensureFirebaseSession} from '../services/auth.service';
import {
  applyPurchaseResult,
  getPremiumState,
  premiumStore,
  selectPremiumStatus,
  subscribePremiumStore,
} from '../store/premiumStore';
import {statusHasAccess} from '../billing/PremiumService';
import {Storage} from '../util';
import {recoverOwnedPurchase} from '../utils/recoverOwnedPurchase';
import {showAppAlert} from './AppAlert';

const SYNC_RETRY_DELAYS_MS = [15_000, 60_000, 5 * 60_000];

function applyPurchaseOutcome(result) {
  applyPurchaseResult(result);
}

function reportProcessedPurchase(pending) {
  premiumStore.setPurchasing(true);
  return pending
    .then(result => applyPurchaseOutcome(result))
    .catch(error => {
      billingLog('purchase_processing_failed', billingErrorFields(error));
      premiumStore.setVerificationUnavailable(true);
    })
    .finally(() => premiumStore.setPurchasing(false));
}

/**
 * Owns the single Play purchase listener and the server entitlement subscription.
 * Re-syncs owned purchases after login, on startup and when the app returns to foreground.
 */
const PremiumBootstrap = () => {
  const {setIsPrime} = useContext(AppContext);

  useEffect(() => {
    const syncPrime = () => {
      const isPremium = statusHasAccess(selectPremiumStatus(getPremiumState()));
      setIsPrime(isPremium);
      Storage.setIsPrime(isPremium);
    };
    syncPrime();
    return subscribePremiumStore(syncPrime);
  }, [setIsPrime]);

  useEffect(() => {
    let unsubscribeEntitlement = () => {};
    const unsubscribeAuth = onAuthStateChanged(user => {
      const uid = user?.uid ?? null;
      if (getPremiumState().uid !== uid) {
        PremiumService.resetSession();
      }
      premiumStore.setUser(uid);
      unsubscribeEntitlement();
      unsubscribeEntitlement = () => {};
      if (!uid) {
        return;
      }
      const queued = PremiumService.flushQueuedPurchases();
      queued.forEach(pending => {
        void reportProcessedPurchase(pending);
      });
      unsubscribeEntitlement = PurchaseRepository.subscribe(
        uid,
        entitlement => premiumStore.setEntitlement(entitlement),
        () => premiumStore.setEntitlementUnavailable(true),
      );
    });

    void ensureFirebaseSession().catch(() => {});

    return () => {
      unsubscribeAuth();
      unsubscribeEntitlement();
    };
  }, []);

  useEffect(() => {
    const removePurchase = BillingService.addPurchaseListener(purchase => {
      const signedInUid = getPremiumState().uid;
      const pending = PremiumService.handlePurchaseUpdate(purchase, signedInUid);
      if (!signedInUid) {
        void pending;
        return;
      }
      void reportProcessedPurchase(
        pending.then(result =>
          result.status === 'queued' ? {status: 'empty'} : result,
        ),
      );
    });

    const removeError = BillingService.addErrorListener(errorEvent => {
      const store = getPremiumState();
      const purchasing = store.purchasing;
      premiumStore.setPurchasing(false);
      if (BillingService.isCancelledError(errorEvent)) {
        if (purchasing) {
          showAppAlert('Purchase cancelled', 'No charge was made.');
        }
        return;
      }
      if (isAlreadyOwnedBillingError(errorEvent)) {
        if (store.uid) {
          void recoverOwnedPurchase();
        }
        return;
      }
      const message =
        errorEvent?.message || 'Purchase could not be completed.';
      if (!purchasing) {
        if (!store.products.length && !store.loadingProducts) {
          premiumStore.setError(message);
        }
        return;
      }
      premiumStore.setError(message);
      showAppAlert('Purchase failed', message);
    });

    return () => {
      removePurchase();
      removeError();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let retryTimer = null;
    let attempt = 0;
    let currentUid = getPremiumState().uid;

    const clearRetry = () => {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    const sync = () => {
      const uid = getPremiumState().uid;
      if (!uid || !PremiumService.isBillingEnabled()) {
        return;
      }
      clearRetry();
      PremiumService.syncOwnedPurchases()
        .then(result => {
          if (cancelled) {
            return;
          }
          applyPurchaseResult(result);
          if (
            result.status === 'verification_unavailable' &&
            attempt < SYNC_RETRY_DELAYS_MS.length
          ) {
            retryTimer = setTimeout(sync, SYNC_RETRY_DELAYS_MS[attempt]);
            attempt += 1;
          } else if (result.status !== 'verification_unavailable') {
            attempt = 0;
          }
        })
        .catch(error => {
          billingLog('owned_purchase_sync_failed', billingErrorFields(error));
        });
    };

    const unsubscribe = subscribePremiumStore(snapshot => {
      if (snapshot.uid !== currentUid) {
        currentUid = snapshot.uid;
        attempt = 0;
        sync();
      }
    });

    sync();
    const appStateSub = AppState.addEventListener('change', next => {
      if (next === 'active') {
        premiumStore.tick();
        attempt = 0;
        sync();
      }
    });
    return () => {
      cancelled = true;
      clearRetry();
      unsubscribe();
      appStateSub.remove();
    };
  }, []);

  useEffect(() => {
    let timer = null;
    const schedule = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      const expiryTime = getPremiumState().entitlement?.expiryTime ?? null;
      if (expiryTime == null) {
        return;
      }
      const delay = expiryTime - Date.now();
      if (delay <= 0 || delay > 2_147_000_000) {
        return;
      }
      timer = setTimeout(() => premiumStore.tick(), delay + 1000);
    };
    schedule();
    const unsubscribe = subscribePremiumStore(schedule);
    return () => {
      unsubscribe();
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, []);

  return null;
};

export default PremiumBootstrap;
