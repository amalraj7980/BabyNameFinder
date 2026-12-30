/** Must match the Android app (`src/billing/config.js`) and Play Console. */
export const PACKAGE_NAME = 'com.genesis.baby.names';
export const MONTHLY_PRODUCT_ID = 'baby-names-monthly';
export const YEARLY_PRODUCT_ID = 'baby-names-yearlypro';
export const LIFETIME_PRODUCT_ID = 'baby_names_lifetime';

export type PlanId = 'monthly' | 'yearly' | 'lifetime';
export type PurchaseType = 'subs' | 'in-app';

export const PRODUCT_TO_PLAN: Record<string, PlanId> = {
  [MONTHLY_PRODUCT_ID]: 'monthly',
  [YEARLY_PRODUCT_ID]: 'yearly',
  [LIFETIME_PRODUCT_ID]: 'lifetime',
};

export const SUBSCRIPTION_PRODUCT_IDS = [MONTHLY_PRODUCT_ID, YEARLY_PRODUCT_ID] as const;

export function isSubscriptionProductId(productId: string): boolean {
  return (SUBSCRIPTION_PRODUCT_IDS as readonly string[]).includes(productId);
}

export function isKnownProductId(productId: string): boolean {
  return productId in PRODUCT_TO_PLAN;
}

/** Same values the app reads from `entitlements/{uid}.status`. */
export type EntitlementStatus =
  | 'active'
  | 'cancelled'
  | 'grace_period'
  | 'on_hold'
  | 'paused'
  | 'pending'
  | 'expired'
  | 'revoked';

/** Latest server-verified state of one Play purchase token (`purchaseRecords/{sha256(token)}`). */
export interface PurchaseRecord {
  uid: string;
  purchaseToken: string;
  productId: string;
  type: PurchaseType;
  status: EntitlementStatus;
  planId: PlanId | null;
  basePlanId: string | null;
  expiryTime: number | null;
  autoRenewing: boolean;
  acknowledged: boolean;
  /** Sticky once a refund / revocation is seen. */
  revoked: boolean;
  linkedPurchaseToken: string | null;
  testPurchase: boolean;
  orderId: string | null;
  updatedAt: number;
}

/** Shape written to `entitlements/{uid}` (read-only for the app). */
export interface EntitlementDoc {
  status: EntitlementStatus;
  planId: PlanId | null;
  productId: string;
  basePlanId: string | null;
  purchaseToken: string;
  expiryTime: number | null;
  autoRenewing: boolean;
}

/** Play `subscriptionsv2.subscriptionState` → entitlement status. */
export function mapSubscriptionState(state: string | null | undefined): EntitlementStatus {
  switch (state) {
    case 'SUBSCRIPTION_STATE_ACTIVE':
      return 'active';
    case 'SUBSCRIPTION_STATE_CANCELED':
      return 'cancelled';
    case 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD':
      return 'grace_period';
    case 'SUBSCRIPTION_STATE_ON_HOLD':
      return 'on_hold';
    case 'SUBSCRIPTION_STATE_PAUSED':
      return 'paused';
    case 'SUBSCRIPTION_STATE_PENDING':
      return 'pending';
    default:
      return 'expired';
  }
}

/** Play v2 string enum or v1 numeric 1. */
export function isAcknowledgedState(value: unknown): boolean {
  if (value === 1 || value === '1') {
    return true;
  }
  if (typeof value !== 'string') {
    return false;
  }
  return value.toUpperCase() === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';
}

/** Initial purchases in pending/expired/revoked must not be acknowledged. */
export function isAcknowledgementEligible(status: EntitlementStatus, revoked = false): boolean {
  if (revoked) {
    return false;
  }
  return status !== 'pending' && status !== 'expired' && status !== 'revoked';
}

/** Retry Play acknowledgement when GET still reports PENDING for an eligible purchase. */
export function shouldRetryPlayAcknowledgement(input: {
  playAcknowledged: boolean;
  status: EntitlementStatus;
  revoked: boolean;
}): boolean {
  return !input.playAcknowledged && isAcknowledgementEligible(input.status, input.revoked);
}

/** Play `purchases.products` purchaseState (0 purchased, 1 canceled/refunded, 2 pending). */
export function mapProductPurchaseState(
  purchaseState: number | null | undefined,
  refundableQuantity: number | null | undefined,
): EntitlementStatus {
  if (purchaseState === 2) {
    return 'pending';
  }
  if (purchaseState === 0 && refundableQuantity !== 0) {
    return 'active';
  }
  return 'revoked';
}

const ACCESS_STATUSES: EntitlementStatus[] = ['active', 'cancelled', 'grace_period'];

export function grantsAccess(record: Pick<PurchaseRecord, 'status' | 'planId' | 'expiryTime'>, now: number): boolean {
  if (!ACCESS_STATUSES.includes(record.status)) {
    return false;
  }
  return record.planId === 'lifetime' || (record.expiryTime != null && record.expiryTime > now);
}

export function entitlementGrantsAccess(
  data: { status?: unknown; planId?: unknown; expiryTime?: unknown } | undefined,
  now: number = Date.now(),
): boolean {
  if (!data) {
    return false;
  }
  return grantsAccess(
    {
      status: data.status as EntitlementStatus,
      planId: (data.planId as PlanId | null) ?? null,
      expiryTime: typeof data.expiryTime === 'number' ? data.expiryTime : null,
    },
    now,
  );
}

function rank(record: PurchaseRecord, now: number): number {
  if (grantsAccess(record, now)) {
    return record.planId === 'lifetime' ? 4 : 3;
  }
  if (record.status === 'on_hold' || record.status === 'paused') {
    return 2;
  }
  if (record.status === 'pending') {
    return 1;
  }
  return 0;
}

/**
 * Picks the single entitlement for a user from all of their purchase tokens:
 * lifetime > active subscription > hold/paused > pending > expired/revoked.
 */
export function selectEntitlement(records: PurchaseRecord[], now: number): PurchaseRecord | null {
  if (!records.length) {
    return null;
  }
  return [...records].sort((a, b) => {
    const byRank = rank(b, now) - rank(a, now);
    if (byRank !== 0) {
      return byRank;
    }
    const byExpiry = (b.expiryTime ?? Number.MAX_SAFE_INTEGER) - (a.expiryTime ?? Number.MAX_SAFE_INTEGER);
    if (byExpiry !== 0) {
      return byExpiry;
    }
    return b.updatedAt - a.updatedAt;
  })[0];
}

export function toEntitlementDoc(record: PurchaseRecord): EntitlementDoc {
  return {
    status: record.status,
    planId: record.planId,
    productId: record.productId,
    basePlanId: record.basePlanId,
    purchaseToken: record.purchaseToken,
    expiryTime: record.expiryTime,
    autoRenewing: record.autoRenewing,
  };
}

/** Response contract consumed by the app's `ServerPurchaseVerifier`. */
export type VerifyResponse =
  | { result: 'verified'; acknowledged: boolean }
  | { result: 'pending' }
  | { result: 'other_account' }
  | { result: 'invalid'; reason: string; code: 'expired' | 'revoked' | 'invalid_purchase' };

export function responseForStatus(status: EntitlementStatus, acknowledged: boolean): VerifyResponse {
  switch (status) {
    case 'pending':
      return { result: 'pending' };
    case 'expired':
      return { result: 'invalid', reason: 'Purchase has expired.', code: 'expired' };
    case 'revoked':
      return { result: 'invalid', reason: 'Purchase was refunded or revoked.', code: 'revoked' };
    default:
      return { result: 'verified', acknowledged };
  }
}
