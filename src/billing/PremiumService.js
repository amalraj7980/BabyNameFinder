import {ANDROID_PACKAGE_NAME} from '../firebase/config';
import {BillingService} from './BillingService';
import {billingErrorFields, billingLog, tokenPrefix} from './billingLog';
import {
  isKnownProductId,
  isSubscriptionPlan,
  isSubscriptionProductId,
} from './config';
import {
  clientPurchaseDecision,
  isAlreadyAcknowledgedBillingError,
} from './purchasePolicy';
import {ServerPurchaseVerifier} from './purchaseVerifier';

const ACCESS_STATUSES = ['active', 'cancelled_active', 'grace_period'];

/**
 * Single source of truth for premium state: the server entitlement, plus transient
 * client flags (a pending Play purchase, or verification currently unreachable).
 */
export function derivePremiumStatus(entitlement, flags, now = Date.now()) {
  const notExpired =
    entitlement != null &&
    (entitlement.planId === 'lifetime' ||
      (entitlement.expiryTime != null && entitlement.expiryTime > now));

  if (entitlement) {
    switch (entitlement.status) {
      case 'active':
        if (notExpired) {
          return 'active';
        }
        break;
      case 'cancelled':
        if (notExpired) {
          return 'cancelled_active';
        }
        break;
      case 'grace_period':
        if (notExpired) {
          return 'grace_period';
        }
        break;
      case 'on_hold':
        return 'account_hold';
      case 'paused':
        return 'paused';
      case 'revoked':
        return 'revoked';
      default:
        break;
    }
  }
  if (flags.pending || entitlement?.status === 'pending') {
    return 'pending';
  }
  if (flags.verificationUnavailable) {
    return 'verification_unavailable';
  }
  if (entitlement) {
    return 'expired';
  }
  return 'free';
}

export const statusHasAccess = status => ACCESS_STATUSES.includes(status);

class PremiumServiceImpl {
  constructor() {
    this.verifier = ServerPurchaseVerifier;
    this.inFlight = new Map();
    this.completedTokens = new Set();
    this.queuedWhileUnsignedIn = [];
  }

  isBillingEnabled() {
    return this.verifier.isConfigured();
  }

  async loadStoreProducts() {
    return BillingService.loadProducts();
  }

  resetSession() {
    this.completedTokens.clear();
  }

  handlePurchaseUpdate(purchase, uid) {
    billingLog('purchase_update_received', {
      productId: purchase.productId,
      tokenPrefix: tokenPrefix(purchase.purchaseToken),
      purchaseState: purchase.purchaseState ?? 'unknown',
      hasUid: Boolean(uid),
    });
    if (!uid) {
      this.queuePurchaseUntilSignedIn(purchase);
      billingLog('purchase_update_queued', {
        productId: purchase.productId,
        tokenPrefix: tokenPrefix(purchase.purchaseToken),
        queueSize: this.queuedWhileUnsignedIn.length,
      });
      return Promise.resolve({status: 'queued'});
    }
    return this.processPurchase(purchase);
  }

  flushQueuedPurchases() {
    const queued = this.queuedWhileUnsignedIn;
    this.queuedWhileUnsignedIn = [];
    if (queued.length > 0) {
      billingLog('purchase_queue_flushed', {count: queued.length});
    }
    return queued.map(purchase => this.processPurchase(purchase));
  }

  clearPurchaseQueue() {
    this.queuedWhileUnsignedIn = [];
  }

  queuePurchaseUntilSignedIn(purchase) {
    const token = purchase.purchaseToken;
    this.queuedWhileUnsignedIn = this.queuedWhileUnsignedIn.filter(
      item => item.purchaseToken !== token,
    );
    this.queuedWhileUnsignedIn.push(purchase);
  }

  processPurchase(purchase, options = {}) {
    const token = purchase.purchaseToken;
    if (!token || !isKnownProductId(purchase.productId)) {
      billingLog('purchase_ignored', {
        productId: purchase.productId,
        tokenPrefix: tokenPrefix(token),
        reason: !token ? 'missing_token' : 'unknown_product',
      });
      return Promise.resolve({status: 'failed', message: 'Unknown purchase.'});
    }
    if (!options.force && this.completedTokens.has(token)) {
      return Promise.resolve({status: 'success'});
    }
    const existing = this.inFlight.get(token);
    if (existing) {
      return existing;
    }
    const task = this.verifyAndAcknowledge(purchase, token).finally(() => {
      this.inFlight.delete(token);
    });
    this.inFlight.set(token, task);
    return task;
  }

  async verifyAndAcknowledge(purchase, token) {
    const productId = purchase.productId;
    const prefix = tokenPrefix(token);
    if (purchase.purchaseState === 'pending') {
      billingLog('purchase_pending', {
        productId,
        tokenPrefix: prefix,
        purchaseState: 'pending',
      });
      return {status: 'pending'};
    }

    billingLog('purchase_verify_started', {
      productId,
      tokenPrefix: prefix,
      purchaseState: purchase.purchaseState ?? 'unknown',
    });
    const result = await this.verifier.verify({
      packageName: ANDROID_PACKAGE_NAME,
      productId,
      purchaseToken: token,
      type: isSubscriptionProductId(productId) ? 'subs' : 'in-app',
    });

    const verifyKind =
      result.kind === 'verified' ||
      result.kind === 'pending' ||
      result.kind === 'invalid' ||
      result.kind === 'other_account'
        ? result.kind
        : 'unavailable';
    billingLog(
      result.kind === 'verified' || result.kind === 'pending'
        ? 'purchase_verify_completed'
        : 'purchase_verify_failed',
      {
        productId,
        tokenPrefix: prefix,
        verifyKind,
        acknowledgementState:
          result.kind === 'verified'
            ? result.acknowledged
              ? 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED'
              : 'ACKNOWLEDGEMENT_STATE_PENDING'
            : undefined,
        reason:
          result.kind === 'invalid' || result.kind === 'unavailable'
            ? result.reason
            : undefined,
      },
    );
    const decision = clientPurchaseDecision({
      purchaseState: purchase.purchaseState,
      verifyKind,
      serverAcknowledged: result.kind === 'verified' && result.acknowledged,
    });

    let remembered = decision.rememberToken;
    if (decision.acknowledge) {
      billingLog('acknowledgement_started', {
        productId,
        tokenPrefix: prefix,
        source: 'client',
        acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      });
      try {
        await BillingService.acknowledge(purchase);
        billingLog('acknowledgement_completed', {
          productId,
          tokenPrefix: prefix,
          source: 'client',
        });
      } catch (error) {
        remembered = false;
        if (isAlreadyAcknowledgedBillingError(error)) {
          billingLog('acknowledgement_completed', {
            productId,
            tokenPrefix: prefix,
            source: 'client',
            alreadyAcknowledged: true,
          });
        } else {
          billingLog('acknowledgement_failed', {
            productId,
            tokenPrefix: prefix,
            source: 'client',
            ...billingErrorFields(error),
          });
        }
      }
    }
    if (remembered) {
      this.completedTokens.add(token);
    } else {
      this.completedTokens.delete(token);
    }

    switch (decision.status) {
      case 'success':
        return {status: 'success'};
      case 'pending':
        return {status: 'pending'};
      case 'other_account':
        return {status: 'other_account'};
      case 'verification_unavailable':
        return {
          status: 'verification_unavailable',
          message: result.kind === 'unavailable' ? result.reason : undefined,
        };
      default:
        if (result.kind === 'invalid') {
          return {
            status: 'failed',
            message: result.reason,
            code: result.code,
          };
        }
        return {status: 'failed', message: 'Purchase is not completed.'};
    }
  }

  async purchasePlan(uid, product, entitlement, currentStatus) {
    let oldPurchaseToken = null;
    let oldProductId = null;
    const hasActiveSub =
      entitlement?.planId != null &&
      isSubscriptionPlan(entitlement.planId) &&
      (statusHasAccess(currentStatus) || currentStatus === 'account_hold');

    if (product.type === 'subs' && hasActiveSub) {
      const owned = await BillingService.getPurchases();
      const ownedSub = owned.find(purchase =>
        isSubscriptionProductId(purchase.productId),
      );
      oldPurchaseToken =
        ownedSub?.purchaseToken ?? entitlement?.purchaseToken ?? null;
      oldProductId = ownedSub?.productId ?? entitlement?.productId ?? null;
    }

    billingLog('purchase_initiated', {
      productId: product.productId,
      planId: product.planId,
      type: product.type,
      hasOfferToken: Boolean(product.offerToken),
      offerId: product.offerId ?? null,
      purchaseOptionId: product.purchaseOptionId ?? null,
      hasReplacement: Boolean(oldPurchaseToken),
    });
    await BillingService.requestPlanPurchase(product, {
      accountId: uid,
      oldPurchaseToken,
      oldProductId,
    });
  }

  async syncOwnedPurchases(options = {}) {
    if (!this.isBillingEnabled()) {
      return {status: 'verification_unavailable'};
    }
    const purchases = await BillingService.getPurchases();
    const seen = new Set();
    const candidates = purchases.filter(purchase => {
      if (
        !purchase.purchaseToken ||
        !isKnownProductId(purchase.productId) ||
        seen.has(purchase.purchaseToken)
      ) {
        return false;
      }
      seen.add(purchase.purchaseToken);
      return true;
    });

    if (!candidates.length) {
      return {status: 'empty'};
    }

    const results = await Promise.all(
      candidates.map(purchase => this.processPurchase(purchase, options)),
    );
    const priority = [
      'success',
      'pending',
      'other_account',
      'verification_unavailable',
      'failed',
    ];
    for (const status of priority) {
      const hit = results.find(result => result.status === status);
      if (hit) {
        return status === 'success' ? {status: 'restored'} : hit;
      }
    }
    return {status: 'empty'};
  }

  async restore() {
    await BillingService.connect();
    return this.syncOwnedPurchases({force: true});
  }

  async openSubscriptionManagement(productId) {
    await BillingService.openSubscriptionManagement(productId);
  }
}

export const PremiumService = new PremiumServiceImpl();
