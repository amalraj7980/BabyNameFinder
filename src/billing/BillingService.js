import {
  deepLinkToSubscriptions,
  endConnection,
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  isUserCancelledError,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
} from 'react-native-iap';
import {Platform} from 'react-native';

import {ANDROID_PACKAGE_NAME} from '../firebase/config';
import {billingErrorFields, billingLog} from './billingLog';
import {
  isAlreadyAcknowledgedBillingError,
  isAlreadyOwnedBillingError,
} from './purchasePolicy';
import {
  ALL_PRODUCT_IDS,
  LIFETIME_OFFER_ID,
  LIFETIME_PRODUCT_ID,
  LIFETIME_PURCHASE_OPTION_ID,
  MONTHLY_PRODUCT_ID,
  PLAN_CHANGE_REPLACEMENT_MODE,
  PLAN_ORDER,
  SUBSCRIPTION_PRODUCT_IDS,
  YEARLY_PRODUCT_ID,
  planIdFromProductId,
} from './config';

/** Play limits obfuscatedAccountId to 64 characters. */
const MAX_OBFUSCATED_ID_LENGTH = 64;

function firstPriceText(...values) {
  for (const value of values) {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (trimmed) {
      return trimmed;
    }
  }
  return '';
}

function priceTextFromMicros(priceAmountMicros) {
  if (!priceAmountMicros) {
    return '';
  }
  const micros = Number(priceAmountMicros);
  if (!Number.isFinite(micros)) {
    return '';
  }
  const amount = micros / 1_000_000;
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
}

function pricedSubscriptionOffers(product) {
  const modern = product.subscriptionOffers ?? [];
  if (modern.length > 0) {
    return modern.map(offer => ({
      basePlanId: offer.basePlanIdAndroid,
      offerId: offer.id ?? offer.offerIdAndroid ?? null,
      offerToken: offer.offerTokenAndroid,
      displayPrice: offer.displayPrice,
      currency: offer.currency,
      phases: offer.pricingPhasesAndroid?.pricingPhaseList ?? [],
    }));
  }
  return (product.subscriptionOfferDetailsAndroid ?? []).map(offer => ({
    basePlanId: offer.basePlanId,
    offerId: offer.offerId ?? null,
    offerToken: offer.offerToken,
    displayPrice: null,
    currency: null,
    phases: offer.pricingPhases?.pricingPhaseList ?? [],
  }));
}

/**
 * One offer per subscription product. Prefer a Play promotional offer when one
 * is actually returned; otherwise use the plain recurring base-plan offer.
 */
export function mapSubscriptionPlan(product) {
  const planId = planIdFromProductId(product.id);
  if (!planId || planId === 'lifetime') {
    return null;
  }
  const offers = pricedSubscriptionOffers(product).filter(offer => offer.offerToken);
  const promotional = offers.find(
    offer => offer.offerId && offer.phases.length > 1,
  );
  const base = offers.find(offer => offer.phases.length === 1) ?? offers[0];
  const offer = promotional ?? base;
  if (!offer?.offerToken) {
    return null;
  }
  const recurring = offer.phases[offer.phases.length - 1];
  const intro = offer.phases.length > 1 ? offer.phases[0] : null;
  const displayPrice = firstPriceText(
    intro?.formattedPrice,
    recurring?.formattedPrice,
    offer.displayPrice,
    product.displayPrice,
    priceTextFromMicros(intro?.priceAmountMicros || recurring?.priceAmountMicros),
  );
  const fullDisplayPrice =
    intro && recurring?.formattedPrice && intro.formattedPrice !== recurring.formattedPrice
      ? recurring.formattedPrice
      : null;

  return {
    planId,
    productId: product.id,
    type: 'subs',
    basePlanId: offer.basePlanId ?? null,
    purchaseOptionId: null,
    offerId: offer.offerId ?? null,
    offerToken: offer.offerToken,
    title: product.title,
    displayPrice,
    fullDisplayPrice,
    discountPercent: null,
    currency:
      intro?.priceCurrencyCode ??
      recurring?.priceCurrencyCode ??
      offer.currency ??
      product.currency,
  };
}

const isDiscountedOffer = offer =>
  Boolean(
    offer.fullPriceMicrosAndroid ||
      offer.discountAmountMicrosAndroid ||
      offer.percentageDiscountAndroid,
  );

const matchesLifetimeOption = offer => {
  const optionId = offer.purchaseOptionIdAndroid ?? offer.purchaseOptionId;
  return !optionId || optionId === LIFETIME_PURCHASE_OPTION_ID;
};

/**
 * Lifetime (`lifetime-purchase`) purchase option. The `lifetime-20-off` offer is
 * used only when Play returns it for this user.
 */
export function mapLifetimePlan(product) {
  const modernOffers = (product.discountOffers ?? []).filter(
    offer => offer.offerTokenAndroid && matchesLifetimeOption(offer),
  );
  const legacyOffers = (product.oneTimePurchaseOfferDetailsAndroid ?? []).filter(
    offer => offer.offerToken && matchesLifetimeOption(offer),
  );

  const discountedModern =
    modernOffers.find(offer => offer.id === LIFETIME_OFFER_ID) ||
    modernOffers.filter(isDiscountedOffer).sort((a, b) => a.price - b.price)[0];
  const discountedLegacy =
    legacyOffers.find(offer => offer.offerId === LIFETIME_OFFER_ID) ||
    legacyOffers.find(offer => offer.fullPriceMicros);
  const baseModern =
    modernOffers.find(offer => !isDiscountedOffer(offer) && offer.id !== LIFETIME_OFFER_ID) ??
    null;
  const baseLegacy =
    legacyOffers.find(offer => !offer.fullPriceMicros && offer.offerId !== LIFETIME_OFFER_ID) ??
    legacyOffers.find(offer => !offer.offerId) ??
    null;

  const chosenModern = discountedModern ?? baseModern ?? modernOffers[0] ?? null;
  const chosenLegacy = discountedLegacy ?? baseLegacy ?? legacyOffers[0] ?? null;
  const usingDiscount = Boolean(discountedModern || (!chosenModern && discountedLegacy));

  const fullMicros = Number(
    discountedModern?.fullPriceMicrosAndroid ?? discountedLegacy?.fullPriceMicros,
  );
  const discountedPriceNumber = discountedModern
    ? discountedModern.price
    : discountedLegacy
      ? Number(discountedLegacy.priceAmountMicros) / 1_000_000
      : null;
  const playPercent = discountedModern?.percentageDiscountAndroid;
  const discountPercent =
    usingDiscount && playPercent
      ? Math.round(playPercent)
      : usingDiscount && fullMicros > 0 && discountedPriceNumber
        ? Math.round((1 - (discountedPriceNumber * 1_000_000) / fullMicros) * 100)
        : null;

  const fullDisplayPrice = firstPriceText(
    baseModern?.displayPrice,
    baseLegacy?.formattedPrice,
    product.displayPrice,
    priceTextFromMicros(discountedLegacy?.fullPriceMicros),
  );
  const displayPrice = firstPriceText(
    chosenModern?.displayPrice,
    chosenLegacy?.formattedPrice,
    product.displayPrice,
    priceTextFromMicros(chosenLegacy?.priceAmountMicros),
  );

  return {
    planId: 'lifetime',
    productId: product.id,
    type: 'in-app',
    basePlanId: null,
    purchaseOptionId: LIFETIME_PURCHASE_OPTION_ID,
    offerId: usingDiscount
      ? discountedModern?.id ?? discountedLegacy?.offerId ?? LIFETIME_OFFER_ID
      : chosenModern?.id ?? chosenLegacy?.offerId ?? null,
    offerToken:
      chosenModern?.offerTokenAndroid ?? chosenLegacy?.offerToken ?? null,
    title: product.title,
    displayPrice,
    fullDisplayPrice:
      usingDiscount && fullDisplayPrice && fullDisplayPrice !== displayPrice
        ? fullDisplayPrice
        : null,
    discountPercent: discountPercent && discountPercent > 0 ? discountPercent : null,
    currency:
      chosenModern?.currency ??
      chosenLegacy?.priceCurrencyCode ??
      product.currency,
  };
}

/**
 * Low-level Google Play Billing wrapper (react-native-iap).
 * No entitlement decisions are made here.
 */
class BillingServiceImpl {
  constructor() {
    this.connected = false;
    this.connecting = null;
    this.purchaseSub = null;
    this.errorSub = null;
    this.purchaseListeners = new Set();
    this.errorListeners = new Set();
    this.billingQueue = Promise.resolve();
    this.purchaseSheet = null;
  }

  isConnected() {
    return this.connected;
  }

  runExclusive(task) {
    const result = this.billingQueue.then(task, task);
    this.billingQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async connect() {
    return this.runExclusive(() => this.connectOnce());
  }

  async connectOnce() {
    if (this.connected) {
      return true;
    }
    if (this.connecting) {
      return this.connecting;
    }

    this.connecting = (async () => {
      try {
        await initConnection();
        this.ensureListeners();
        this.connected = true;
        return true;
      } catch (error) {
        this.connected = false;
        throw error;
      } finally {
        this.connecting = null;
      }
    })();

    return this.connecting;
  }

  async disconnect() {
    return this.runExclusive(async () => {
      this.purchaseSub?.remove();
      this.errorSub?.remove();
      this.purchaseSub = null;
      this.errorSub = null;
      if (this.connected) {
        try {
          await endConnection();
        } catch (_) {
          // ignore
        }
      }
      this.connected = false;
    });
  }

  ensureListeners() {
    if (!this.purchaseSub) {
      this.purchaseSub = purchaseUpdatedListener(purchase => {
        this.purchaseListeners.forEach(listener => listener(purchase));
      });
    }
    if (!this.errorSub) {
      this.errorSub = purchaseErrorListener(error => {
        this.errorListeners.forEach(listener => listener(error));
      });
    }
  }

  addPurchaseListener(listener) {
    this.ensureListeners();
    this.purchaseListeners.add(listener);
    return () => {
      this.purchaseListeners.delete(listener);
    };
  }

  addErrorListener(listener) {
    this.ensureListeners();
    this.errorListeners.add(listener);
    return () => {
      this.errorListeners.delete(listener);
    };
  }

  async loadProducts() {
    await this.waitForPurchaseSheet();
    return this.runExclusive(() => this.queryStoreProducts());
  }

  isDeveloperArgumentError(error) {
    if (!error || typeof error !== 'object') {
      return false;
    }
    const code = String(error.code ?? '');
    const message = String(error.message ?? '');
    return (
      code === 'developer-error' ||
      /invalid arguments provided to the api/i.test(message)
    );
  }

  async queryStoreProducts() {
    await this.connectOnce();
    try {
      return await this.fetchMappedProducts();
    } catch (error) {
      if (!this.isDeveloperArgumentError(error)) {
        throw error;
      }
      await new Promise(resolve => {
        setTimeout(resolve, 600);
      });
      return this.fetchMappedProducts();
    }
  }

  async fetchSkuGroup(skus, type) {
    try {
      const value = await fetchProducts({skus, type});
      return {value: Array.isArray(value) ? value : [], error: null};
    } catch (error) {
      return {value: [], error};
    }
  }

  async fetchMappedProducts() {
    const monthly = await this.fetchSkuGroup([MONTHLY_PRODUCT_ID], 'subs');
    const yearly = await this.fetchSkuGroup([YEARLY_PRODUCT_ID], 'subs');
    const lifetime = await this.fetchSkuGroup([LIFETIME_PRODUCT_ID], 'in-app');

    const items = [...monthly.value, ...yearly.value, ...lifetime.value];
    if (monthly.error && yearly.error && lifetime.error) {
      throw monthly.error;
    }

    const mapped = this.mapFetchedProducts(items);
    if (
      mapped.length === 0 &&
      (monthly.error || yearly.error || lifetime.error)
    ) {
      throw monthly.error ?? yearly.error ?? lifetime.error;
    }
    return mapped;
  }

  mapFetchedProducts(items) {
    const mapped = [];
    items.forEach(item => {
      if (item.platform !== 'android') {
        return;
      }
      if (item.productStatusAndroid && item.productStatusAndroid !== 'ok') {
        return;
      }
      if (
        SUBSCRIPTION_PRODUCT_IDS.includes(item.id) &&
        item.type === 'subs'
      ) {
        const plan = mapSubscriptionPlan(item);
        if (plan?.displayPrice && plan.offerToken) {
          mapped.push(plan);
        }
      } else if (item.id === LIFETIME_PRODUCT_ID && item.type === 'in-app') {
        const plan = mapLifetimePlan(item);
        if (plan.displayPrice && plan.offerToken) {
          mapped.push(plan);
        }
      }
    });
    mapped.sort(
      (a, b) => PLAN_ORDER.indexOf(a.planId) - PLAN_ORDER.indexOf(b.planId),
    );
    billingLog('products_mapped', {
      plans: mapped.map(plan => ({
        planId: plan.planId,
        productId: plan.productId,
        offerId: plan.offerId,
        purchaseOptionId: plan.purchaseOptionId,
        hasOfferToken: Boolean(plan.offerToken),
        displayPrice: plan.displayPrice,
        fullDisplayPrice: plan.fullDisplayPrice,
        discountPercent: plan.discountPercent,
      })),
    });
    return mapped;
  }

  async requestPlanPurchase(product, options) {
    await this.connect();
    const obfuscatedAccountId =
      options.accountId.length <= MAX_OBFUSCATED_ID_LENGTH
        ? options.accountId
        : undefined;
    const sheet = this.launchPurchase(
      product,
      obfuscatedAccountId,
      options.oldPurchaseToken,
      options.oldProductId,
    );
    this.purchaseSheet = sheet.then(
      () => undefined,
      () => undefined,
    );
    try {
      await sheet;
    } finally {
      this.purchaseSheet = null;
    }
  }

  async launchPurchase(
    product,
    obfuscatedAccountId,
    oldPurchaseToken,
    oldProductId,
  ) {
    if (product.type === 'subs') {
      if (!product.offerToken) {
        throw new Error('Subscription offer is not available.');
      }
      await requestPurchase({
        type: 'subs',
        request: {
          google: {
            skus: [product.productId],
            subscriptionOffers: [
              {sku: product.productId, offerToken: product.offerToken},
            ],
            obfuscatedAccountId,
            ...(oldPurchaseToken
              ? {
                  purchaseToken: oldPurchaseToken,
                  subscriptionProductReplacementParams: {
                    oldProductId: oldProductId || product.productId,
                    replacementMode: PLAN_CHANGE_REPLACEMENT_MODE,
                  },
                }
              : {}),
          },
        },
      });
      return;
    }

    if (!product.offerToken) {
      throw new Error('This purchase option is not available.');
    }
    await requestPurchase({
      type: 'in-app',
      request: {
        google: {
          skus: [product.productId],
          obfuscatedAccountId,
          offerToken: product.offerToken,
        },
      },
    });
  }

  async getPurchases() {
    await this.waitForPurchaseSheet();
    return this.runExclusive(async () => {
      await this.connectOnce();
      const purchases = await getAvailablePurchases({
        alsoPublishToEventListenerIOS: false,
        includeSuspendedAndroid: true,
      });
      return (Array.isArray(purchases) ? purchases : []).filter(purchase =>
        ALL_PRODUCT_IDS.includes(purchase.productId),
      );
    });
  }

  async acknowledge(purchase) {
    return this.runExclusive(async () => {
      await this.connectOnce();
      try {
        await finishTransaction({purchase, isConsumable: false});
      } catch (error) {
        billingLog('acknowledgement_failed', {
          productId: purchase.productId,
          source: 'billing_client',
          ...billingErrorFields(error),
        });
        throw error;
      }
    });
  }

  async waitForPurchaseSheet() {
    if (this.purchaseSheet) {
      await this.purchaseSheet;
    }
  }

  async openSubscriptionManagement(productId) {
    return this.runExclusive(async () => {
      await deepLinkToSubscriptions({
        skuAndroid: productId || MONTHLY_PRODUCT_ID,
        packageNameAndroid: ANDROID_PACKAGE_NAME,
      });
    });
  }

  isCancelledError(error) {
    return isUserCancelledError(error);
  }

  isAlreadyOwnedError(error) {
    return isAlreadyOwnedBillingError(error);
  }

  isAlreadyAcknowledgedError(error) {
    return isAlreadyAcknowledgedBillingError(error);
  }

  getPlatform() {
    return Platform.OS === 'ios' ? 'ios' : 'android';
  }
}

export const BillingService = new BillingServiceImpl();
