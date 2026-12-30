import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Animated,
  Linking,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, {Defs, RadialGradient, Rect, Stop} from 'react-native-svg';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useFocusEffect} from '@react-navigation/native';

import {DesignTokens as T} from '../../theme/designTokens';
import {getTabBarStyle} from '../../routes/tabBarStyles';
import {PRIVACY_POLICY_URL, TERMS_OF_USE_URL} from '../../constants/appInfo';
import {usePurchase} from '../../hooks/usePurchase';
import {restoreResultMessage} from '../../utils/recoverOwnedPurchase';
import {showAppAlert} from '../../components/AppAlert';
import styles from './premiumScreenStyles';

const FEATURES = [
  {
    id: 'ai',
    icon: 'sparkles',
    title: 'Baby Name AI',
    text: 'Ask for names, meanings, and origins.',
    color: T.colors.primary,
  },
  {
    id: 'heritage',
    icon: 'library-outline',
    title: 'Heritage styles',
    text: 'Unlock Heritage name collections.',
    color: T.colors.gold,
  },
  {
    id: 'collections',
    icon: 'diamond-outline',
    title: 'Premium styles',
    text: 'Unlock Vibe and Premium collections.',
    color: T.colors.secondary,
  },
  {
    id: 'discover',
    icon: 'heart-outline',
    title: 'Richer discovery',
    text: 'Keep exploring Pro styles and AI ideas.',
    color: T.colors.accentMint,
  },
];

const PLAN_COPY = {
  monthly: {
    name: 'Monthly',
    period: 'per month',
    cta: 'Get Monthly',
    hint: 'Auto-renews monthly. Cancel anytime in Google Play.',
  },
  yearly: {
    name: 'Yearly',
    period: 'per year',
    cta: 'Get Yearly',
    hint: 'Auto-renews yearly. Cancel anytime in Google Play.',
    badge: 'Best Value',
  },
  lifetime: {
    name: 'Lifetime',
    period: 'one-time purchase',
    cta: 'Get Lifetime',
    hint: 'Pay once. Pro stays on this Google Play account.',
  },
};

const STATUS_COPY = {
  cancelled_active:
    'Your subscription is cancelled and stays active until the current period ends.',
  grace_period:
    'Google Play is retrying payment. Pro stays available during the grace period.',
  account_hold:
    'Your subscription is on hold. Update payment in Google Play to restore Pro.',
  paused: 'Your subscription is paused. Pro access is currently unavailable.',
  pending:
    'Your purchase is pending. Pro unlocks after Google Play confirms payment.',
  expired: 'Your previous subscription has expired.',
  revoked: 'A previous purchase was refunded or revoked.',
  verification_unavailable:
    'We could not confirm Pro access yet. Restore purchases or try again shortly.',
};

const Radio = ({active}) => (
  <View style={[styles.radio, active && styles.radioActive]}>
    {active ? (
      <Ionicons name="checkmark" size={13} color={T.colors.textOnPrimary} />
    ) : null}
  </View>
);

const openLegalUrl = (title, url) => {
  Linking.openURL(url).catch(() => {
    showAppAlert(title, url);
  });
};

const InAppPurchase = ({navigation}) => {
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState('lifetime');
  const fade = useRef(new Animated.Value(0)).current;
  const awaitingPurchaseSuccess = useRef(false);
  const {
    products,
    entitlement,
    status,
    billingEnabled,
    loadingProducts,
    purchasing,
    restoring,
    busy,
    error,
    isPremium,
    loadProducts,
    purchase,
    restore,
    manageSubscription,
  } = usePurchase();

  useFocusEffect(
    useCallback(() => {
      const parent = navigation.getParent();
      parent?.setOptions({
        tabBarStyle: {display: 'none', height: 0},
      });
      return () => {
        parent?.setOptions({
          tabBarStyle: getTabBarStyle(insets.bottom),
        });
      };
    }, [navigation, insets.bottom]),
  );

  useEffect(() => {
    void loadProducts();
    Animated.timing(fade, {
      toValue: 1,
      duration: 420,
      useNativeDriver: true,
    }).start();
  }, [fade, loadProducts]);

  const selectedProduct = products.find(product => product.planId === selected);
  const selectedCopy = PLAN_COPY[selected];
  const lifetimePlan = useMemo(
    () => ({
      copy: PLAN_COPY.lifetime,
      product: products.find(product => product.planId === 'lifetime') || null,
    }),
    [products],
  );
  const subscriptionPlans = useMemo(
    () =>
      ['yearly', 'monthly'].map(planId => ({
        planId,
        copy: PLAN_COPY[planId],
        product: products.find(product => product.planId === planId) || null,
      })),
    [products],
  );

  const onPurchase = useCallback(async () => {
    if (busy || !selectedProduct) {
      return;
    }
    const result = await purchase(selected);
    if (result?.status === 'started') {
      awaitingPurchaseSuccess.current = true;
      return;
    }
    if (result?.status === 'cancelled') {
      showAppAlert('Purchase cancelled', 'No charge was made.');
      return;
    }
    if (result?.status === 'failed') {
      showAppAlert('Purchase failed', result.message || 'Please try again.');
      return;
    }
    if (result?.status === 'pending') {
      showAppAlert(
        'Purchase pending',
        'Pro unlocks after Google Play confirms payment.',
      );
    }
  }, [busy, purchase, selected, selectedProduct]);

  useEffect(() => {
    if (!awaitingPurchaseSuccess.current || purchasing) {
      return;
    }
    if (isPremium) {
      awaitingPurchaseSuccess.current = false;
      showAppAlert('Pro unlocked', 'Your purchase is verified and Pro is now active.');
      return;
    }
    if (status === 'pending') {
      awaitingPurchaseSuccess.current = false;
      showAppAlert(
        'Purchase pending',
        'Pro unlocks after Google Play confirms payment.',
      );
    }
  }, [isPremium, purchasing, status]);

  const onRestore = useCallback(async () => {
    const result = await restore();
    const message = restoreResultMessage(result);
    showAppAlert(message.ok ? 'Restored' : 'Restore', message.text);
  }, [restore]);

  const bottomPad = Math.max(insets.bottom, Platform.OS === 'android' ? 16 : 12);
  const lifetimeActive = selected === 'lifetime';
  const lifetimeDiscount =
    lifetimePlan.product?.discountPercent && lifetimePlan.product?.fullDisplayPrice
      ? `${lifetimePlan.product.discountPercent}% off`
      : null;
  const ctaPrice = selectedProduct?.displayPrice;
  const ctaLabel = purchasing
    ? 'Processing…'
    : isPremium
      ? 'Pro is active'
      : ctaPrice
        ? `${selectedCopy?.cta || 'Continue'} · ${ctaPrice}`
        : selectedCopy?.cta || 'Continue';

  return (
    <View style={styles.root}>
      <Svg style={styles.glow} pointerEvents="none">
        <Defs>
          <RadialGradient id="proScreenGlow" cx="50%" cy="0%" rx="90%" ry="100%">
            <Stop offset="0" stopColor={T.colors.primary} stopOpacity={0.28} />
            <Stop offset="1" stopColor={T.colors.primary} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#proScreenGlow)" />
      </Svg>

      <View style={[styles.safe, {paddingTop: insets.top}]}>
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={onRestore}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Restore purchases"
            hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}>
            {restoring ? (
              <ActivityIndicator color={T.colors.primary} />
            ) : (
              <Text style={styles.restoreTop}>Restore</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Close">
            <Ionicons name="close" size={18} color={T.colors.textPrimary} />
          </TouchableOpacity>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}>
          <Animated.View style={{opacity: fade}}>
            <View style={styles.hero}>
              <View style={styles.crown}>
                <Ionicons name="diamond" size={26} color={T.colors.primary} />
              </View>
              <Text style={styles.title}>
                Baby Names <Text style={styles.titleAccent}>Pro</Text>
              </Text>
              <Text style={styles.subtitle}>
                {isPremium
                  ? 'Pro is active on this account.'
                  : 'Unlock Baby Name AI and premium collections with a plan that fits your search.'}
              </Text>
            </View>

            {isPremium ? (
              <View style={styles.statusCard}>
                <Ionicons name="checkmark-circle" size={20} color={T.colors.success} />
                <Text style={styles.statusText}>
                  Pro is active
                  {entitlement?.planId
                    ? ` · ${PLAN_COPY[entitlement.planId]?.name || 'Pro'}`
                    : ''}
                </Text>
              </View>
            ) : STATUS_COPY[status] ? (
              <View style={styles.statusCardWarn}>
                <Ionicons
                  name="information-circle"
                  size={20}
                  color={T.colors.primary}
                />
                <Text style={styles.statusText}>{STATUS_COPY[status]}</Text>
              </View>
            ) : null}

            <View style={styles.features}>
              {FEATURES.map(item => (
                <View key={item.id} style={styles.feature}>
                  <View
                    style={[
                      styles.featureIcon,
                      {backgroundColor: `${item.color}24`},
                    ]}>
                    <Ionicons name={item.icon} size={18} color={item.color} />
                  </View>
                  <Text style={styles.featureTitle}>{item.title}</Text>
                  <Text style={styles.featureText}>{item.text}</Text>
                </View>
              ))}
            </View>

            <Text style={styles.sectionLabel}>Choose a plan</Text>
            {loadingProducts && !products.length ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator color={T.colors.primary} />
                <Text style={styles.loadingText}>Loading Google Play prices…</Text>
              </View>
            ) : null}

            <TouchableOpacity
              accessibilityRole="radio"
              accessibilityState={{selected: lifetimeActive}}
              activeOpacity={0.9}
              onPress={() => setSelected('lifetime')}>
              <View style={[styles.lifetime, lifetimeActive && styles.selected]}>
                <View style={styles.lifetimeTop}>
                  {lifetimeDiscount ? (
                    <View style={styles.discount}>
                      <Ionicons
                        name="gift-outline"
                        size={12}
                        color={T.colors.textOnPrimary}
                      />
                      <Text style={styles.discountText}>{lifetimeDiscount}</Text>
                    </View>
                  ) : null}
                  <View style={styles.lifetimeMeta} />
                  <Radio active={lifetimeActive} />
                </View>
                <View style={styles.lifetimeBottom}>
                  <View style={styles.lifetimeCopy}>
                    <Text style={styles.lifetimeName}>
                      {lifetimePlan.copy.name}
                    </Text>
                    <Text style={styles.period}>{lifetimePlan.copy.period}</Text>
                  </View>
                  <View style={styles.lifetimePrice}>
                    {lifetimePlan.product?.fullDisplayPrice ? (
                      <Text style={styles.oldPrice}>
                        {lifetimePlan.product.fullDisplayPrice}
                      </Text>
                    ) : null}
                    <Text style={styles.bigPrice} numberOfLines={1}>
                      {lifetimePlan.product?.displayPrice || 'Price unavailable'}
                    </Text>
                  </View>
                </View>
              </View>
            </TouchableOpacity>

            <View style={styles.subs}>
              {subscriptionPlans.map(({planId, copy, product}) => {
                const active = selected === planId;
                return (
                  <TouchableOpacity
                    key={planId}
                    accessibilityRole="radio"
                    accessibilityState={{selected: active}}
                    activeOpacity={0.85}
                    onPress={() => setSelected(planId)}
                    style={[styles.sub, active && styles.selected]}>
                    <View style={styles.subTop}>
                      <Text style={styles.subName}>{copy.name}</Text>
                      <Radio active={active} />
                    </View>
                    <Text
                      style={styles.subPrice}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}>
                      {product?.displayPrice || 'Price unavailable'}
                    </Text>
                    <Text style={styles.period}>{copy.period}</Text>
                    {copy.badge ? (
                      <View style={styles.bestValue}>
                        <Text style={styles.bestValueText}>{copy.badge}</Text>
                      </View>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <Text style={styles.disclaimer}>
              Payment is charged to your Google Play account. Subscriptions renew
              automatically unless cancelled at least 24 hours before the end of
              the current period. Lifetime Pro is a one-time purchase and does not
              renew.
            </Text>
          </Animated.View>
        </ScrollView>

        <View style={[styles.footer, {paddingBottom: bottomPad}]}>
          <TouchableOpacity
            style={[
              styles.action,
              (!selectedProduct || busy || isPremium) && styles.actionDisabled,
            ]}
            onPress={onPurchase}
            disabled={!selectedProduct || busy || isPremium}
            activeOpacity={0.9}
            accessibilityRole="button"
            accessibilityLabel={ctaLabel}>
            {purchasing ? (
              <ActivityIndicator color={T.colors.textOnPrimary} />
            ) : (
              <>
                <Text style={styles.actionText} numberOfLines={1}>
                  {ctaLabel}
                </Text>
                <View style={styles.actionIcon}>
                  <Ionicons
                    name="arrow-forward"
                    size={20}
                    color={T.colors.primary}
                  />
                </View>
              </>
            )}
          </TouchableOpacity>

          {!billingEnabled ? (
            <Text style={styles.helperText}>
              Purchases stay unavailable until verification is configured.
            </Text>
          ) : (
            <Text style={styles.note}>{selectedCopy?.hint}</Text>
          )}

          {isPremium && entitlement?.planId !== 'lifetime' ? (
            <TouchableOpacity
              style={styles.manageBtn}
              onPress={() => {
                manageSubscription().catch(() => {
                  showAppAlert(
                    'Manage subscription',
                    'Open Google Play subscriptions to manage or cancel.',
                  );
                });
              }}>
              <Text style={styles.manageText}>Manage subscription</Text>
            </TouchableOpacity>
          ) : null}

          <View style={styles.links}>
            <TouchableOpacity
              onPress={() => openLegalUrl('Terms of Use', TERMS_OF_USE_URL)}
              accessibilityRole="link"
              accessibilityLabel="Terms of Use"
              hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
              <Text style={styles.link}>Terms of Use</Text>
            </TouchableOpacity>
            <Text style={styles.linkDot}>·</Text>
            <TouchableOpacity
              onPress={() =>
                openLegalUrl('Privacy Policy', PRIVACY_POLICY_URL)
              }
              accessibilityRole="link"
              accessibilityLabel="Privacy Policy"
              hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
              <Text style={styles.link}>Privacy Policy</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  );
};

export default InAppPurchase;
