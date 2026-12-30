import { createHash } from 'crypto';

import { getAuth } from 'firebase-admin/auth';
import {
  FieldValue,
  getFirestore,
  type QueryDocumentSnapshot,
  type Transaction,
} from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { onRequest } from 'firebase-functions/v2/https';
import { onMessagePublished } from 'firebase-functions/v2/pubsub';

import {
  LIFETIME_PRODUCT_ID,
  MONTHLY_PRODUCT_ID,
  PACKAGE_NAME,
  isAcknowledgementEligible,
  isKnownProductId,
  isSubscriptionProductId,
  responseForStatus,
  selectEntitlement,
  shouldRetryPlayAcknowledgement,
  toEntitlementDoc,
  type PurchaseRecord,
  type PurchaseType,
  type VerifyResponse,
} from './entitlement';
import { classifyUnavailableError, settleAcknowledgement, tokenPrefix } from './playErrors';

/** Loaded on first purchase check so function discovery stays fast at deploy time. */
function playApi(): Promise<typeof import('./play')> {
  return import('./play');
}

const isInvalidPurchase = (error: unknown): error is Error =>
  error instanceof Error && error.name === 'InvalidPurchaseError';

const db = getFirestore();
const REGION = 'asia-south1';
/** Pub/Sub topic configured in Play Console → Monetization setup → Real-time developer notifications. */
const RTDN_TOPIC = 'play-billing-rtdn';
/** Play `SubscriptionNotification.notificationType` SUBSCRIPTION_REVOKED. */
const SUBSCRIPTION_REVOKED = 12;

const records = () => db.collection('purchaseRecords');
const recordId = (token: string) => createHash('sha256').update(token).digest('hex');

class OtherAccountError extends Error {}

/** Rebuilds `entitlements/{uid}` from every purchase token bound to the user. */
async function recomputeEntitlement(uid: string): Promise<void> {
  const snap = await records().where('uid', '==', uid).get();
  const best = selectEntitlement(
    snap.docs.map((d: QueryDocumentSnapshot) => d.data() as PurchaseRecord),
    Date.now(),
  );
  const ref = db.collection('entitlements').doc(uid);
  if (!best) {
    await ref.delete();
    return;
  }
  await ref.set({ ...toEntitlementDoc(best), updatedAt: FieldValue.serverTimestamp() });
}

/**
 * Verifies a token with Google Play, binds it to `uid` (first claim wins),
 * acknowledges it, and refreshes the user's entitlement. Safe to call repeatedly.
 */
async function verifyAndRecord(
  uid: string,
  input: { type: PurchaseType; productId: string; purchaseToken: string },
): Promise<VerifyResponse> {
  const prefix = tokenPrefix(input.purchaseToken);
  logger.info('purchase_verify_started', {
    productId: input.productId,
    tokenPrefix: prefix,
    type: input.type,
  });
  const play = await (await playApi()).fetchPlayPurchase(input.type, input.productId, input.purchaseToken);

  if (play.obfuscatedAccountId && play.obfuscatedAccountId !== uid) {
    logger.info('purchase_verify_failed', {
      productId: input.productId,
      tokenPrefix: prefix,
      reason: 'other_account',
    });
    throw new OtherAccountError();
  }

  const ref = records().doc(recordId(input.purchaseToken));
  const record = await db.runTransaction(async (tx: Transaction) => {
    const existing = await tx.get(ref);
    const prev = existing.exists ? (existing.data() as PurchaseRecord) : null;
    if (prev && prev.uid !== uid) {
      throw new OtherAccountError();
    }
    const revoked = prev?.revoked === true || play.status === 'revoked';
    const next: PurchaseRecord = {
      uid,
      purchaseToken: input.purchaseToken,
      productId: input.productId,
      type: input.type,
      status: revoked ? 'revoked' : play.status,
      planId: play.planId,
      basePlanId: play.basePlanId,
      expiryTime: play.expiryTime,
      autoRenewing: play.autoRenewing,
      acknowledged: play.acknowledged,
      revoked,
      linkedPurchaseToken: play.linkedPurchaseToken,
      testPurchase: play.testPurchase,
      orderId: play.orderId,
      updatedAt: Date.now(),
    };
    tx.set(ref, next);
    return next;
  });

  await recomputeEntitlement(uid);
  logger.info('entitlement_activation', {
    productId: input.productId,
    tokenPrefix: prefix,
    status: record.status,
    acknowledgementState: play.acknowledgementState,
  });

  const eligible = isAcknowledgementEligible(record.status, record.revoked);
  if (eligible && !record.acknowledged) {
    logger.info('acknowledgement_started', {
      productId: record.productId,
      tokenPrefix: prefix,
      source: 'play_developer_api',
      acknowledgementState: play.acknowledgementState,
    });
  }
  record.acknowledged = await settleAcknowledgement({
    acknowledged: record.acknowledged,
    eligible,
    acknowledge: async () =>
      (await playApi()).acknowledgePlayPurchase(record.type, record.productId, record.purchaseToken),
    markAcknowledged: () => ref.update({ acknowledged: true }).then(() => undefined),
    onFailure: error =>
      logger.warn('acknowledgement_failed', {
        productId: record.productId,
        tokenPrefix: prefix,
        source: 'play_developer_api',
        cause: classifyUnavailableError(error),
        error: String(error),
      }),
  });
  if (eligible) {
    logger.info(record.acknowledged ? 'acknowledgement_completed' : 'acknowledgement_pending', {
      productId: record.productId,
      tokenPrefix: prefix,
      acknowledgementState: record.acknowledged
        ? 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED'
        : 'ACKNOWLEDGEMENT_STATE_PENDING',
    });
  }
  logger.info('purchase_verify_completed', {
    productId: input.productId,
    tokenPrefix: prefix,
    status: record.status,
    acknowledged: record.acknowledged,
  });

  return responseForStatus(record.status, record.acknowledged);
}

const isPurchaseType = (value: unknown): value is PurchaseType => value === 'subs' || value === 'in-app';

/**
 * POST { packageName, productId, purchaseToken, type } with `Authorization: Bearer <Firebase ID token>`.
 * The uid always comes from the verified ID token, never from the body.
 */
export const verifyPurchase = onRequest(
  { region: REGION, invoker: 'public', timeoutSeconds: 30, maxInstances: 10 },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ result: 'invalid', reason: 'Method not allowed.' });
      return;
    }

    const bearer = /^Bearer (.+)$/.exec(req.get('Authorization') ?? '')?.[1];
    if (!bearer) {
      res.status(401).json({ result: 'invalid', reason: 'Missing ID token.' });
      return;
    }
    let uid: string;
    try {
      uid = (await getAuth().verifyIdToken(bearer)).uid;
    } catch {
      res.status(401).json({ result: 'invalid', reason: 'Invalid ID token.' });
      return;
    }

    const { packageName, productId, purchaseToken, type } = (req.body ?? {}) as Record<string, unknown>;
    if (
      packageName !== PACKAGE_NAME ||
      typeof productId !== 'string' ||
      !isKnownProductId(productId) ||
      typeof purchaseToken !== 'string' ||
      purchaseToken.length === 0 ||
      !isPurchaseType(type) ||
      (type === 'subs') !== isSubscriptionProductId(productId)
    ) {
      res.status(400).json({ result: 'invalid', reason: 'Invalid request.' });
      return;
    }

    try {
      res.status(200).json(await verifyAndRecord(uid, { type, productId, purchaseToken }));
    } catch (error) {
      if (error instanceof OtherAccountError) {
        res.status(200).json({ result: 'other_account' });
        return;
      }
      if (isInvalidPurchase(error)) {
        res.status(200).json({ result: 'invalid', reason: error.message, code: 'invalid_purchase' });
        return;
      }
      const cause = classifyUnavailableError(error);
      logger.error('purchase_verify_failed', {
        uid,
        productId,
        tokenPrefix: tokenPrefix(typeof purchaseToken === 'string' ? purchaseToken : null),
        cause,
        error: String(error),
      });
      res.status(503).json({ result: 'unavailable', reason: 'verification_unavailable', cause });
    }
  },
);

type RtdnPayload = {
  packageName?: string;
  subscriptionNotification?: { notificationType?: number; purchaseToken?: string; subscriptionId?: string };
  oneTimeProductNotification?: { notificationType?: number; purchaseToken?: string; sku?: string };
  voidedPurchaseNotification?: { purchaseToken?: string; productType?: number };
  testNotification?: unknown;
};

/**
 * Google Play real-time developer notifications: renewals, cancellations, grace period,
 * account hold, expiry, refunds and revocations keep `entitlements/{uid}` current.
 */
export const playBillingNotifications = onMessagePublished(
  { topic: RTDN_TOPIC, region: REGION, retry: true },
  async event => {
    const payload = event.data.message.json as RtdnPayload;
    if (payload.packageName !== PACKAGE_NAME) {
      return;
    }
    if (payload.testNotification) {
      logger.info('Received Play RTDN test notification');
      return;
    }

    const sub = payload.subscriptionNotification;
    const oneTime = payload.oneTimeProductNotification;
    const voided = payload.voidedPurchaseNotification;
    const token = sub?.purchaseToken ?? oneTime?.purchaseToken ?? voided?.purchaseToken;
    if (!token) {
      return;
    }

    const ref = records().doc(recordId(token));
    const snap = await ref.get();

    const prefix = tokenPrefix(token);
    if (!snap.exists) {
      if (voided) {
        return;
      }
      const type: PurchaseType = sub ? 'subs' : 'in-app';
      const productId = sub
        ? sub.subscriptionId ?? MONTHLY_PRODUCT_ID
        : oneTime?.sku ?? LIFETIME_PRODUCT_ID;
      const play = await (await playApi()).fetchPlayPurchase(type, productId, token).catch(() => null);
      const uid = play?.obfuscatedAccountId;
      if (!uid || !(await getAuth().getUser(uid).catch(() => null))) {
        logger.info('rtdn_unclaimed_unknown_account', { productId, tokenPrefix: prefix });
        return;
      }
      await verifyAndRecord(uid, { type, productId, purchaseToken: token }).catch(error =>
        logger.warn('rtdn_claim_failed', {
          productId,
          tokenPrefix: prefix,
          error: String(error),
        }),
      );
      return;
    }

    const record = snap.data() as PurchaseRecord;
    if (voided || sub?.notificationType === SUBSCRIPTION_REVOKED) {
      await ref.update({ revoked: true, status: 'revoked', updatedAt: Date.now() });
    } else {
      const play = await (await playApi()).fetchPlayPurchase(record.type, record.productId, token);
      const revoked = record.revoked || play.status === 'revoked';
      let acknowledged = play.acknowledged;
      if (
        shouldRetryPlayAcknowledgement({
          playAcknowledged: play.acknowledged,
          status: revoked ? 'revoked' : play.status,
          revoked,
        })
      ) {
        logger.info('acknowledgement_started', {
          productId: record.productId,
          tokenPrefix: prefix,
          source: 'rtdn',
          acknowledgementState: play.acknowledgementState,
        });
        acknowledged = await settleAcknowledgement({
          acknowledged: false,
          eligible: true,
          acknowledge: async () =>
            (await playApi()).acknowledgePlayPurchase(record.type, record.productId, token),
          markAcknowledged: async () => undefined,
          onFailure: error =>
            logger.warn('acknowledgement_failed', {
              productId: record.productId,
              tokenPrefix: prefix,
              source: 'rtdn',
              cause: classifyUnavailableError(error),
              error: String(error),
            }),
        });
        logger.info(acknowledged ? 'acknowledgement_completed' : 'acknowledgement_pending', {
          productId: record.productId,
          tokenPrefix: prefix,
          source: 'rtdn',
          acknowledgementState: acknowledged
            ? 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED'
            : 'ACKNOWLEDGEMENT_STATE_PENDING',
        });
      }
      await ref.update({
        status: revoked ? 'revoked' : play.status,
        revoked,
        planId: play.planId,
        basePlanId: play.basePlanId,
        expiryTime: play.expiryTime,
        autoRenewing: play.autoRenewing,
        acknowledged,
        linkedPurchaseToken: play.linkedPurchaseToken,
        orderId: play.orderId,
        updatedAt: Date.now(),
      });
    }
    await recomputeEntitlement(record.uid);
  },
);
