import {BillingService, PremiumService, derivePremiumStatus} from '../billing';

const listeners = new Set();

const initialState = () => ({
  uid: null,
  entitlement: null,
  entitlementLoaded: false,
  entitlementUnavailable: false,
  pendingPurchase: false,
  verificationUnavailable: false,
  clock: Date.now(),
  connecting: false,
  loadingProducts: false,
  purchasing: false,
  restoring: false,
  products: [],
  error: null,
});

let state = initialState();

const emit = () => {
  listeners.forEach(listener => listener(state));
};

const setState = patch => {
  state = {...state, ...(typeof patch === 'function' ? patch(state) : patch)};
  emit();
};

export const getPremiumState = () => state;

export const subscribePremiumStore = listener => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const selectPremiumStatus = (snapshot = state) =>
  derivePremiumStatus(
    snapshot.entitlement,
    {
      pending: snapshot.pendingPurchase,
      verificationUnavailable:
        snapshot.verificationUnavailable || snapshot.entitlementUnavailable,
    },
    snapshot.clock,
  );

export const premiumStore = {
  setUser(uid) {
    if (state.uid === uid) {
      return;
    }
    setState({
      uid,
      entitlement: null,
      entitlementLoaded: false,
      entitlementUnavailable: false,
      pendingPurchase: false,
      verificationUnavailable: false,
      purchasing: false,
      restoring: false,
      error: null,
    });
  },

  setEntitlement(entitlement) {
    setState(current => ({
      entitlement,
      entitlementLoaded: true,
      entitlementUnavailable: false,
      clock: Date.now(),
      pendingPurchase: entitlement ? false : current.pendingPurchase,
      verificationUnavailable: entitlement
        ? false
        : current.verificationUnavailable,
    }));
  },

  setEntitlementUnavailable(value) {
    setState(current => ({
      entitlementUnavailable: value && !current.entitlement,
      entitlementLoaded: true,
    }));
  },

  setPendingPurchase(pendingPurchase) {
    setState({pendingPurchase});
  },

  setVerificationUnavailable(verificationUnavailable) {
    setState({verificationUnavailable});
  },

  tick() {
    setState({clock: Date.now()});
  },

  async connectAndLoadProducts() {
    setState({connecting: true, loadingProducts: true, error: null});
    try {
      await BillingService.connect();
      const products = await PremiumService.loadStoreProducts();
      setState({
        products: products.length > 0 ? products : state.products,
        connecting: false,
        loadingProducts: false,
        error: products.length > 0 ? null : state.error,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to connect to billing';
      setState({
        connecting: false,
        loadingProducts: false,
        error: message,
      });
    }
  },

  setPurchasing(purchasing) {
    setState({purchasing});
  },

  setRestoring(restoring) {
    setState({restoring});
  },

  setError(error) {
    setState({error});
  },

  getProductForPlan(planId) {
    return state.products.find(product => product.planId === planId);
  },
};

export function applyPurchaseResult(result) {
  premiumStore.setPendingPurchase(result.status === 'pending');
  premiumStore.setVerificationUnavailable(
    result.status === 'verification_unavailable',
  );
}

export const teardownBillingListeners = async () => {
  await BillingService.disconnect();
};
