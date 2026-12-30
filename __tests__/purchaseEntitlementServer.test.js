const {
  entitlementGrantsAccess,
  grantsAccess,
  mapProductPurchaseState,
  mapSubscriptionState,
  selectEntitlement,
} = require('../functions/lib/entitlement');

const record = overrides => ({
  uid: 'user-1',
  purchaseToken: 'token',
  productId: 'baby-names-monthly',
  type: 'subs',
  status: 'active',
  planId: 'monthly',
  basePlanId: 'monthly-base',
  expiryTime: Date.now() + 86_400_000,
  autoRenewing: true,
  acknowledged: true,
  revoked: false,
  linkedPurchaseToken: null,
  testPurchase: true,
  orderId: 'GPA.1',
  updatedAt: Date.now(),
  ...overrides,
});

describe('server entitlement selection', () => {
  it('maps Play subscription and lifetime states', () => {
    expect(mapSubscriptionState('SUBSCRIPTION_STATE_ACTIVE')).toBe('active');
    expect(mapSubscriptionState('SUBSCRIPTION_STATE_CANCELED')).toBe('cancelled');
    expect(mapSubscriptionState('SUBSCRIPTION_STATE_IN_GRACE_PERIOD')).toBe(
      'grace_period',
    );
    expect(mapSubscriptionState('SUBSCRIPTION_STATE_ON_HOLD')).toBe('on_hold');
    expect(mapProductPurchaseState(0, 1)).toBe('active');
    expect(mapProductPurchaseState(2, 1)).toBe('pending');
    expect(mapProductPurchaseState(1, 0)).toBe('revoked');
  });

  it('keeps lifetime access when a subscription expires', () => {
    const now = Date.now();
    const best = selectEntitlement(
      [
        record({
          status: 'expired',
          expiryTime: now - 1000,
          updatedAt: now,
        }),
        record({
          productId: 'baby_names_lifetime',
          type: 'in-app',
          planId: 'lifetime',
          expiryTime: null,
          status: 'active',
          updatedAt: now - 10,
        }),
      ],
      now,
    );
    expect(best.planId).toBe('lifetime');
    expect(grantsAccess(best, now)).toBe(true);
  });

  it('does not grant access for pending or refunded purchases', () => {
    const now = Date.now();
    expect(
      entitlementGrantsAccess(
        {status: 'pending', planId: 'monthly', expiryTime: now + 1000},
        now,
      ),
    ).toBe(false);
    expect(
      entitlementGrantsAccess(
        {status: 'revoked', planId: 'lifetime', expiryTime: null},
        now,
      ),
    ).toBe(false);
    expect(
      entitlementGrantsAccess(
        {status: 'cancelled', planId: 'yearly', expiryTime: now + 1000},
        now,
      ),
    ).toBe(true);
  });
});
