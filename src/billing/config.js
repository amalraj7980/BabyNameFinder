/** Google Play product IDs — must match Play Console exactly. */
export const MONTHLY_PRODUCT_ID = 'baby-names-monthly';
export const YEARLY_PRODUCT_ID = 'baby-names-yearlypro';
export const LIFETIME_PRODUCT_ID = 'baby_names_lifetime';
export const LIFETIME_PURCHASE_OPTION_ID = 'lifetime-purchase';
export const LIFETIME_OFFER_ID = 'lifetime-20-off';

export const PLAN_ORDER = ['monthly', 'yearly', 'lifetime'];

export const SUBSCRIPTION_PRODUCT_IDS = [MONTHLY_PRODUCT_ID, YEARLY_PRODUCT_ID];
export const LIFETIME_PRODUCT_IDS = [LIFETIME_PRODUCT_ID];
export const ALL_PRODUCT_IDS = [...SUBSCRIPTION_PRODUCT_IDS, ...LIFETIME_PRODUCT_IDS];

export const PRODUCT_TO_PLAN = {
  [MONTHLY_PRODUCT_ID]: 'monthly',
  [YEARLY_PRODUCT_ID]: 'yearly',
  [LIFETIME_PRODUCT_ID]: 'lifetime',
};

/**
 * HTTPS endpoint of the trusted purchase-verification backend
 * (calls the Google Play Developer API and writes `entitlements/{uid}`).
 */
export const PURCHASE_VERIFICATION_URL =
  'https://asia-south1-baby-name-finder-dd77d.cloudfunctions.net/verifyPurchase';

export const isBillingEnabled = () => PURCHASE_VERIFICATION_URL.length > 0;

/** Play Billing item-level plan change: `ReplacementMode.WITH_TIME_PRORATION`. */
export const PLAN_CHANGE_REPLACEMENT_MODE = 'with-time-proration';

export const isSubscriptionPlan = planId =>
  planId === 'monthly' || planId === 'yearly';

export const planIdFromProductId = productId => PRODUCT_TO_PLAN[productId] || null;

export const isKnownProductId = productId =>
  ALL_PRODUCT_IDS.includes(productId);

export const isSubscriptionProductId = productId =>
  SUBSCRIPTION_PRODUCT_IDS.includes(productId);
