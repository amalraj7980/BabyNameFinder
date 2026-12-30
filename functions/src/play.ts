import { androidpublisher, auth } from '@googleapis/androidpublisher';

import {
  LIFETIME_PRODUCT_ID,
  PACKAGE_NAME,
  PRODUCT_TO_PLAN,
  isAcknowledgedState,
  isSubscriptionProductId,
  mapProductPurchaseState,
  mapSubscriptionState,
  type EntitlementStatus,
  type PlanId,
  type PurchaseType,
} from './entitlement';
import { isAlreadyAcknowledgedPlayError, requirePlayAcknowledged } from './playErrors';

/**
 * Uses the function's runtime service account (Application Default Credentials).
 * That account must be invited in Play Console → Users and permissions.
 */
const publisher = androidpublisher({
  version: 'v3',
  auth: new auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/androidpublisher'] }),
});

export class InvalidPurchaseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidPurchaseError';
  }
}

export interface PlayPurchase {
  status: EntitlementStatus;
  planId: PlanId;
  basePlanId: string | null;
  expiryTime: number | null;
  autoRenewing: boolean;
  acknowledged: boolean;
  acknowledgementState: string | number | null;
  obfuscatedAccountId: string | null;
  linkedPurchaseToken: string | null;
  testPurchase: boolean;
  orderId: string | null;
}

/** Play returns 400/404/410 for tokens that do not exist for this package/product. */
function isInvalidTokenError(error: unknown): boolean {
  const status = (error as { code?: unknown; status?: unknown })?.code ?? (error as { status?: unknown })?.status;
  return status === 400 || status === 404 || status === 410;
}

async function fetchSubscription(productId: string, token: string): Promise<PlayPurchase> {
  const { data } = await publisher.purchases.subscriptionsv2.get({ packageName: PACKAGE_NAME, token });
  const item = data.lineItems?.find(li => li.productId === productId);
  if (!item) {
    throw new InvalidPurchaseError(`Token is not for ${productId}.`);
  }
  const planId = PRODUCT_TO_PLAN[productId];
  if (!planId || planId === 'lifetime') {
    throw new InvalidPurchaseError(`Unknown subscription product: ${productId}`);
  }
  return {
    status: mapSubscriptionState(data.subscriptionState),
    planId,
    basePlanId: item.offerDetails?.basePlanId ?? null,
    expiryTime: item.expiryTime ? Date.parse(item.expiryTime) : null,
    autoRenewing: item.autoRenewingPlan?.autoRenewEnabled === true,
    acknowledged: isAcknowledgedState(data.acknowledgementState),
    acknowledgementState: data.acknowledgementState ?? null,
    obfuscatedAccountId: data.externalAccountIdentifiers?.obfuscatedExternalAccountId ?? null,
    linkedPurchaseToken: data.linkedPurchaseToken ?? null,
    testPurchase: data.testPurchase != null,
    orderId: item.latestSuccessfulOrderId ?? null,
  };
}

async function fetchLifetime(token: string): Promise<PlayPurchase> {
  const { data } = await publisher.purchases.products.get({
    packageName: PACKAGE_NAME,
    productId: LIFETIME_PRODUCT_ID,
    token,
  });
  return {
    status: mapProductPurchaseState(data.purchaseState, data.refundableQuantity),
    planId: 'lifetime',
    basePlanId: null,
    expiryTime: null,
    autoRenewing: false,
    acknowledged: isAcknowledgedState(data.acknowledgementState),
    acknowledgementState: data.acknowledgementState ?? null,
    obfuscatedAccountId: data.obfuscatedExternalAccountId ?? null,
    linkedPurchaseToken: null,
    testPurchase: data.purchaseType === 0,
    orderId: data.orderId ?? null,
  };
}

export async function fetchPlayPurchase(
  type: PurchaseType,
  productId: string,
  token: string,
): Promise<PlayPurchase> {
  if (type === 'subs' && !isSubscriptionProductId(productId)) {
    throw new InvalidPurchaseError(`Unexpected product ${productId} for type ${type}.`);
  }
  if (type === 'in-app' && productId !== LIFETIME_PRODUCT_ID) {
    throw new InvalidPurchaseError(`Unexpected product ${productId} for type ${type}.`);
  }
  try {
    return type === 'subs' ? await fetchSubscription(productId, token) : await fetchLifetime(token);
  } catch (error) {
    if (error instanceof InvalidPurchaseError) {
      throw error;
    }
    if (isInvalidTokenError(error)) {
      throw new InvalidPurchaseError('Purchase token not found on Google Play.');
    }
    throw error;
  }
}

/** Acknowledges on Play so the purchase is not auto-refunded after 3 days. Never consumes. */
export async function acknowledgePlayPurchase(type: PurchaseType, productId: string, token: string): Promise<void> {
  try {
    if (type === 'subs') {
      await publisher.purchases.subscriptions.acknowledge({
        packageName: PACKAGE_NAME,
        subscriptionId: productId,
        token,
        requestBody: {},
      });
    } else {
      await publisher.purchases.products.acknowledge({
        packageName: PACKAGE_NAME,
        productId,
        token,
        requestBody: {},
      });
    }
  } catch (error) {
    if (!isAlreadyAcknowledgedPlayError(error)) {
      throw error;
    }
  }
  const confirmed = await fetchPlayPurchase(type, productId, token);
  requirePlayAcknowledged(confirmed.acknowledged, confirmed.acknowledgementState);
}
