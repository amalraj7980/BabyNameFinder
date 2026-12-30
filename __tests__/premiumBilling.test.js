import {
  clientPurchaseDecision,
  isAlreadyOwnedBillingError,
  premiumGateMode,
  recoveryForPurchaseError,
} from '../src/billing/purchasePolicy';
import {
  derivePremiumStatus,
  statusHasAccess,
} from '../src/billing/PremiumService';
import {mapLifetimePlan, mapSubscriptionPlan} from '../src/billing/BillingService';
import {parseEntitlement} from '../src/billing/PurchaseRepository';
import {
  LIFETIME_OFFER_ID,
  LIFETIME_PRODUCT_ID,
  MONTHLY_PRODUCT_ID,
} from '../src/billing/config';

jest.mock('../src/firebase/auth', () => ({
  getCurrentUser: jest.fn(() => null),
}));
jest.mock('../src/services/auth.service', () => ({
  ensureFirebaseSession: jest.fn(async () => {}),
}));
jest.mock('../src/firebase/firestore', () => ({
  entitlementDocument: jest.fn(),
}));
jest.mock('@react-native-firebase/firestore', () => ({
  onSnapshot: jest.fn(() => jest.fn()),
}));
jest.mock('react-native-iap', () => ({
  deepLinkToSubscriptions: jest.fn(),
  endConnection: jest.fn(),
  fetchProducts: jest.fn(),
  finishTransaction: jest.fn(),
  getAvailablePurchases: jest.fn(),
  initConnection: jest.fn(),
  isUserCancelledError: jest.fn(),
  purchaseErrorListener: jest.fn(() => ({remove: jest.fn()})),
  purchaseUpdatedListener: jest.fn(() => ({remove: jest.fn()})),
  requestPurchase: jest.fn(),
}));

describe('premium entitlement derivation', () => {
  const now = 1_700_000_000_000;

  it('grants access for active, cancelled-but-unexpired, and grace subscriptions', () => {
    expect(
      statusHasAccess(
        derivePremiumStatus(
          {status: 'active', planId: 'monthly', expiryTime: now + 1000},
          {pending: false, verificationUnavailable: false},
          now,
        ),
      ),
    ).toBe(true);
    expect(
      derivePremiumStatus(
        {status: 'cancelled', planId: 'yearly', expiryTime: now + 1000},
        {pending: false, verificationUnavailable: false},
        now,
      ),
    ).toBe('cancelled_active');
    expect(
      derivePremiumStatus(
        {status: 'grace_period', planId: 'monthly', expiryTime: now + 1000},
        {pending: false, verificationUnavailable: false},
        now,
      ),
    ).toBe('grace_period');
  });

  it('keeps lifetime access and denies pending, hold, expired, and revoked', () => {
    expect(
      statusHasAccess(
        derivePremiumStatus(
          {status: 'active', planId: 'lifetime', expiryTime: null},
          {pending: false, verificationUnavailable: false},
          now,
        ),
      ),
    ).toBe(true);
    expect(
      statusHasAccess(
        derivePremiumStatus(
          {status: 'pending', planId: 'monthly', expiryTime: now + 1000},
          {pending: true, verificationUnavailable: false},
          now,
        ),
      ),
    ).toBe(false);
    expect(
      derivePremiumStatus(
        {status: 'on_hold', planId: 'monthly', expiryTime: now + 1000},
        {pending: false, verificationUnavailable: false},
        now,
      ),
    ).toBe('account_hold');
    expect(
      statusHasAccess(
        derivePremiumStatus(
          {status: 'revoked', planId: 'lifetime', expiryTime: null},
          {pending: false, verificationUnavailable: false},
          now,
        ),
      ),
    ).toBe(false);
  });
});

describe('purchase policy', () => {
  it('never grants premium from a client purchase callback', () => {
    expect(
      clientPurchaseDecision({
        purchaseState: 'purchased',
        verifyKind: 'verified',
        serverAcknowledged: false,
      }),
    ).toEqual({
      status: 'success',
      acknowledge: true,
      grantPremium: false,
      rememberToken: false,
    });
    expect(
      clientPurchaseDecision({
        purchaseState: 'pending',
        verifyKind: 'verified',
        serverAcknowledged: true,
      }).grantPremium,
    ).toBe(false);
  });

  it('restores already-owned purchases and paywalls free users', () => {
    expect(isAlreadyOwnedBillingError({code: 'E_ALREADY_OWNED'})).toBe(true);
    expect(recoveryForPurchaseError({code: 'E_ALREADY_OWNED'}, false)).toBe(
      'restore',
    );
    expect(
      premiumGateMode({
        isPremium: false,
        signedIn: true,
        entitlementLoaded: true,
        ownedPurchaseUnverified: false,
      }),
    ).toBe('paywall');
  });
});

describe('Play product mapping', () => {
  it('maps a monthly subscription from the recurring Play price', () => {
    const plan = mapSubscriptionPlan({
      id: MONTHLY_PRODUCT_ID,
      title: 'Monthly Pro',
      displayPrice: '₹199.00',
      currency: 'INR',
      subscriptionOffers: [
        {
          basePlanIdAndroid: 'monthly-base',
          offerTokenAndroid: 'offer-token',
          displayPrice: '₹199.00',
          currency: 'INR',
          pricingPhasesAndroid: {
            pricingPhaseList: [
              {
                formattedPrice: '₹199.00',
                priceAmountMicros: '199000000',
                priceCurrencyCode: 'INR',
              },
            ],
          },
        },
      ],
    });
    expect(plan.planId).toBe('monthly');
    expect(plan.displayPrice).toBe('₹199.00');
    expect(plan.offerToken).toBe('offer-token');
  });

  it('shows the lifetime 20% offer only when Play returns it', () => {
    const discounted = mapLifetimePlan({
      id: LIFETIME_PRODUCT_ID,
      title: 'Lifetime Pro',
      displayPrice: '₹1,999.00',
      currency: 'INR',
      discountOffers: [
        {
          id: null,
          purchaseOptionIdAndroid: 'lifetime-purchase',
          offerTokenAndroid: 'base-token',
          displayPrice: '₹1,999.00',
          price: 1999,
          currency: 'INR',
        },
        {
          id: LIFETIME_OFFER_ID,
          purchaseOptionIdAndroid: 'lifetime-purchase',
          offerTokenAndroid: 'discount-token',
          displayPrice: '₹1,599.00',
          fullPriceMicrosAndroid: '1999000000',
          price: 1599,
          currency: 'INR',
          percentageDiscountAndroid: 20,
        },
      ],
    });
    expect(discounted.offerToken).toBe('discount-token');
    expect(discounted.displayPrice).toBe('₹1,599.00');
    expect(discounted.fullDisplayPrice).toBe('₹1,999.00');
    expect(discounted.discountPercent).toBe(20);

    const regular = mapLifetimePlan({
      id: LIFETIME_PRODUCT_ID,
      title: 'Lifetime Pro',
      displayPrice: '₹1,999.00',
      currency: 'INR',
      discountOffers: [
        {
          id: null,
          purchaseOptionIdAndroid: 'lifetime-purchase',
          offerTokenAndroid: 'base-token',
          displayPrice: '₹1,999.00',
          price: 1999,
          currency: 'INR',
        },
      ],
    });
    expect(regular.displayPrice).toBe('₹1,999.00');
    expect(regular.fullDisplayPrice).toBeNull();
    expect(regular.discountPercent).toBeNull();
  });
});

describe('entitlement parsing', () => {
  it('reads a server entitlement and ignores unknown statuses', () => {
    expect(
      parseEntitlement({
        status: 'active',
        planId: 'yearly',
        productId: 'baby-names-yearlypro',
        expiryTime: 123,
        autoRenewing: true,
      }).planId,
    ).toBe('yearly');
    expect(parseEntitlement({status: 'hacked'})).toBeNull();
  });
});
