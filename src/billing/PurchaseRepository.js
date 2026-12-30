import {onSnapshot} from '@react-native-firebase/firestore';

import {entitlementDocument} from '../firebase/firestore';

const SERVER_STATUSES = [
  'active',
  'cancelled',
  'grace_period',
  'on_hold',
  'paused',
  'pending',
  'expired',
  'revoked',
];
const PLAN_IDS = ['monthly', 'yearly', 'lifetime'];

const toMillis = value => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (value && typeof value.toMillis === 'function') {
    return value.toMillis();
  }
  return null;
};

const asString = value =>
  typeof value === 'string' && value.length > 0 ? value : null;

export function parseEntitlement(data) {
  if (!data) {
    return null;
  }
  const status = data.status;
  if (!SERVER_STATUSES.includes(status)) {
    return null;
  }
  const planId = PLAN_IDS.includes(data.planId) ? data.planId : null;
  return {
    status,
    planId,
    productId: asString(data.productId),
    basePlanId: asString(data.basePlanId),
    purchaseToken: asString(data.purchaseToken),
    expiryTime: toMillis(data.expiryTime),
    autoRenewing: data.autoRenewing === true,
    updatedAt: toMillis(data.updatedAt),
  };
}

/**
 * Read-only access to the server-written entitlement at `entitlements/{uid}`.
 * Firestore's offline cache keeps the last server state available offline.
 */
class PurchaseRepositoryImpl {
  subscribe(uid, onNext, onError) {
    return onSnapshot(
      entitlementDocument(uid),
      snapshot => {
        const data = snapshot.exists() ? snapshot.data() : undefined;
        onNext(parseEntitlement(data), snapshot.metadata.fromCache);
      },
      error => onError(error),
    );
  }
}

export const PurchaseRepository = new PurchaseRepositoryImpl();
