function errorText(error) {
  if (error == null) {
    return '';
  }
  if (typeof error === 'string') {
    return error.toLowerCase();
  }
  if (typeof error !== 'object') {
    return String(error).toLowerCase();
  }
  return [error.code, error.message, error.responseCode]
    .filter(value => value != null)
    .join(' ')
    .toLowerCase();
}

/** Play "already subscribed" / ITEM_ALREADY_OWNED. Recovery is restore, not a new purchase. */
export function isAlreadyOwnedBillingError(error) {
  const text = errorText(error);
  return (
    text.includes('already-owned') ||
    text.includes('already_owned') ||
    text.includes('e_already_owned') ||
    text.includes('item_already_owned') ||
    text.includes('already owned') ||
    text.includes('already subscribed')
  );
}

export function isAlreadyAcknowledgedBillingError(error) {
  const text = errorText(error);
  return (
    text.includes('already acknowledged') ||
    text.includes('already been acknowledged') ||
    text.includes('alreadyacknowledged')
  );
}

export function recoveryForPurchaseError(error, cancelled) {
  if (cancelled) {
    return 'cancel';
  }
  if (isAlreadyOwnedBillingError(error)) {
    return 'restore';
  }
  return 'fail';
}

/**
 * What the client does after Play reports a purchase. Premium stays locked until
 * Firestore `entitlements/{uid}` says the purchase is active.
 */
export function clientPurchaseDecision(input) {
  if (input.purchaseState === 'pending' || input.verifyKind === 'pending') {
    return {
      status: 'pending',
      acknowledge: false,
      grantPremium: false,
      rememberToken: false,
    };
  }

  if (input.verifyKind === 'verified') {
    const playNeedsAck = !input.serverAcknowledged;
    return {
      status: 'success',
      acknowledge: playNeedsAck,
      grantPremium: false,
      rememberToken: !playNeedsAck,
    };
  }
  if (input.verifyKind === 'unavailable') {
    return {
      status: 'verification_unavailable',
      acknowledge: false,
      grantPremium: false,
      rememberToken: false,
    };
  }
  if (input.verifyKind === 'other_account') {
    return {
      status: 'other_account',
      acknowledge: false,
      grantPremium: false,
      rememberToken: false,
    };
  }
  return {
    status: 'failed',
    acknowledge: false,
    grantPremium: false,
    rememberToken: false,
  };
}

export function premiumGateMode(input) {
  if (input.isPremium) {
    return 'allow';
  }
  if (input.signedIn && !input.entitlementLoaded) {
    return 'checking';
  }
  if (input.ownedPurchaseUnverified) {
    return 'retry';
  }
  return 'paywall';
}
