import {useCallback, useEffect, useState} from 'react';

import {BillingService, PremiumService, statusHasAccess} from '../billing';
import {recoveryForPurchaseError} from '../billing/purchasePolicy';
import {
  getPremiumState,
  premiumStore,
  selectPremiumStatus,
  subscribePremiumStore,
} from '../store/premiumStore';
import {recoverOwnedPurchase, restoreResultMessage} from '../utils/recoverOwnedPurchase';
import {ensureFirebaseSession} from '../services/auth.service';
import {getCurrentUser} from '../firebase/auth';

export function usePremiumSnapshot() {
  const [snapshot, setSnapshot] = useState(getPremiumState);
  useEffect(() => subscribePremiumStore(setSnapshot), []);
  return snapshot;
}

/**
 * Purchase actions for screens. Purchase results are handled once, globally,
 * by PremiumBootstrap's listener.
 */
export function usePurchase() {
  const snapshot = usePremiumSnapshot();
  const status = selectPremiumStatus(snapshot);
  const billingEnabled = PremiumService.isBillingEnabled();

  const loadProducts = useCallback(async () => {
    await premiumStore.connectAndLoadProducts();
  }, []);

  const purchase = useCallback(async planId => {
    await ensureFirebaseSession();
    const uid = getCurrentUser()?.uid ?? getPremiumState().uid;
    if (!uid) {
      return {status: 'failed', message: 'Please sign in to purchase Pro.'};
    }
    const current = getPremiumState();
    if (current.purchasing || current.restoring) {
      return {status: 'failed', message: 'A purchase is already in progress.'};
    }
    const product = premiumStore.getProductForPlan(planId);
    if (!product) {
      return {status: 'failed', message: 'This plan is not available right now.'};
    }
    premiumStore.setPurchasing(true);
    premiumStore.setError(null);
    try {
      await PremiumService.purchasePlan(
        uid,
        product,
        current.entitlement,
        selectPremiumStatus(current),
      );
      return {status: 'started'};
    } catch (err) {
      premiumStore.setPurchasing(false);
      const recovery = recoveryForPurchaseError(
        err,
        BillingService.isCancelledError(err),
      );
      if (recovery === 'cancel') {
        return {status: 'cancelled'};
      }
      if (recovery === 'restore') {
        const restored = await recoverOwnedPurchase();
        return restored;
      }
      const message =
        err instanceof Error ? err.message : 'Purchase could not be completed.';
      premiumStore.setError(message);
      return {status: 'failed', message};
    }
  }, []);

  const restore = useCallback(async () => {
    await ensureFirebaseSession();
    const uid = getCurrentUser()?.uid ?? getPremiumState().uid;
    if (!uid) {
      return {
        status: 'failed',
        message: 'Please sign in to restore purchases.',
      };
    }
    if (!billingEnabled) {
      return {
        status: 'verification_unavailable',
        message: 'Purchase verification is unavailable right now.',
      };
    }
    const result = await recoverOwnedPurchase();
    return result;
  }, [billingEnabled]);

  const manageSubscription = useCallback(async () => {
    const productId = snapshot.entitlement?.productId;
    await PremiumService.openSubscriptionManagement(productId);
  }, [snapshot.entitlement?.productId]);

  return {
    products: snapshot.products,
    entitlement: snapshot.entitlement,
    status,
    billingEnabled,
    connecting: snapshot.connecting,
    loadingProducts: snapshot.loadingProducts,
    purchasing: snapshot.purchasing,
    restoring: snapshot.restoring,
    busy:
      snapshot.connecting ||
      snapshot.loadingProducts ||
      snapshot.purchasing ||
      snapshot.restoring,
    error: snapshot.error,
    isPremium: statusHasAccess(status),
    loadProducts,
    purchase,
    restore,
    manageSubscription,
    restoreResultMessage,
    getProductForPlan: premiumStore.getProductForPlan,
  };
}
