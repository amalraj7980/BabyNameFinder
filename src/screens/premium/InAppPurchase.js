import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Linking,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useFocusEffect} from '@react-navigation/native';

import {Fonts} from '../../styles';
import {DesignTokens as T} from '../../theme/designTokens';
import {getTabBarStyle} from '../../routes/tabBarStyles';
import {PRIVACY_POLICY_URL, TERMS_OF_USE_URL} from '../../constants/appInfo';
import {PLAN_ORDER} from '../../billing/config';
import {usePurchase} from '../../hooks/usePurchase';
import {restoreResultMessage} from '../../utils/recoverOwnedPurchase';
import styles from './premiumScreenStyles';

const BENEFITS = [
  {
    id: 'ai',
    icon: 'sparkles',
    title: 'Baby Name AI',
    subtitle: 'Ask for names, meanings, origins, and sibling matches.',
  },
  {
    id: 'collections',
    icon: 'diamond-outline',
    title: 'Premium collections',
    subtitle: 'Unlock Heritage, Vibe, and Premium name styles.',
  },
  {
    id: 'discover',
    icon: 'heart-outline',
    title: 'Richer discovering',
    subtitle: 'Keep exploring with Pro styles and AI name ideas.',
  },
];

const PLAN_COPY = {
  monthly: {
    name: 'Monthly Pro',
    period: 'per month',
    cta: 'Subscribe Monthly',
    hint: 'Auto-renews monthly. Cancel anytime in Google Play.',
  },
  yearly: {
    name: 'Yearly Pro',
    period: 'per year',
    cta: 'Subscribe Yearly',
    hint: 'Auto-renews yearly. Cancel anytime in Google Play.',
    badge: 'Best Value',
  },
  lifetime: {
    name: 'Lifetime Pro',
    period: 'one-time purchase',
    cta: 'Unlock Lifetime Pro',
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

const InAppPurchase = ({navigation}) => {
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState('yearly');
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

  const plans = useMemo(
    () =>
      PLAN_ORDER.map(planId => ({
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
      Alert.alert('Purchase cancelled', 'No charge was made.');
      return;
    }
    if (result?.status === 'failed') {
      Alert.alert('Purchase failed', result.message || 'Please try again.');
      return;
    }
    if (result?.status === 'pending') {
      Alert.alert(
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
      Alert.alert('Pro unlocked', 'Your purchase is verified and Pro is now active.');
      return;
    }
    if (status === 'pending') {
      awaitingPurchaseSuccess.current = false;
      Alert.alert(
        'Purchase pending',
        'Pro unlocks after Google Play confirms payment.',
      );
    }
  }, [isPremium, purchasing, status]);

  const onRestore = useCallback(async () => {
    const result = await restore();
    const message = restoreResultMessage(result);
    Alert.alert(message.ok ? 'Restored' : 'Restore', message.text);
  }, [restore]);

  const bottomPad = Math.max(insets.bottom, Platform.OS === 'android' ? 16 : 12);
  const ctaLabel = purchasing
    ? 'Processing…'
    : selectedCopy?.cta || 'Continue';

  return (
    <View style={[styles.root, {paddingTop: insets.top}]}>
      <LinearGradient
        colors={[T.colors.background, T.colors.backgroundEnd, '#F8EBE4']}
        style={styles.flex}
        pointerEvents="none"
      />
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Go back">
          <Ionicons name="chevron-back" size={20} color={T.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Baby Names Pro</Text>
        <View style={styles.backBtnPlaceholder} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, {paddingBottom: bottomPad + 18}]}>
        <Animated.View style={{opacity: fade}}>
          <LinearGradient
            colors={['#C17B74', '#B56C66', '#8F534E']}
            start={{x: 0, y: 0}}
            end={{x: 1, y: 1}}
            style={styles.hero}>
            <View style={styles.heroBadge}>
              <Ionicons name="diamond" size={14} color="#FFF8F2" />
              <Text style={styles.heroBadgeText}>PRO</Text>
            </View>
            <Text style={styles.heroTitle}>Find the name with more confidence</Text>
            <Text style={styles.heroSub}>
              Unlock Baby Name AI and premium collections with a plan that fits
              your search.
            </Text>
          </LinearGradient>

          {isPremium ? (
            <View style={styles.statusCard}>
              <Ionicons name="checkmark-circle" size={20} color="#2F9E5B" />
              <Text style={styles.statusText}>
                Pro is active
                {entitlement?.planId
                  ? ` · ${PLAN_COPY[entitlement.planId]?.name || 'Pro'}`
                  : ''}
              </Text>
            </View>
          ) : STATUS_COPY[status] ? (
            <View style={styles.statusCardWarn}>
              <Ionicons name="information-circle" size={20} color={T.colors.primary} />
              <Text style={styles.statusText}>{STATUS_COPY[status]}</Text>
            </View>
          ) : null}

          <Text style={styles.sectionTitle}>What Pro unlocks</Text>
          {BENEFITS.map(item => (
            <View key={item.id} style={styles.benefitRow}>
              <View style={styles.benefitIcon}>
                <Ionicons name={item.icon} size={18} color={T.colors.primary} />
              </View>
              <View style={styles.benefitTextCol}>
                <Text style={styles.benefitTitle}>{item.title}</Text>
                <Text style={styles.benefitSub}>{item.subtitle}</Text>
              </View>
            </View>
          ))}

          <Text style={styles.sectionTitle}>Choose a plan</Text>
          {loadingProducts && !products.length ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator color={T.colors.primary} />
              <Text style={styles.loadingText}>Loading Google Play prices…</Text>
            </View>
          ) : null}

          {plans.map(({planId, copy, product}) => {
            const active = selected === planId;
            const discount =
              product?.discountPercent && product.fullDisplayPrice
                ? `${product.discountPercent}% off`
                : null;
            return (
              <TouchableOpacity
                key={planId}
                style={[styles.planCard, active && styles.planCardActive]}
                onPress={() => setSelected(planId)}
                activeOpacity={0.9}
                accessibilityRole="button"
                accessibilityState={{selected: active}}
                accessibilityLabel={copy.name}>
                <View style={styles.planTop}>
                  <View style={styles.planTitleCol}>
                    <Text style={styles.planName}>{copy.name}</Text>
                    <Text style={styles.planPeriod}>{copy.period}</Text>
                  </View>
                  {copy.badge ? (
                    <View style={styles.bestValue}>
                      <Text style={styles.bestValueText}>{copy.badge}</Text>
                    </View>
                  ) : null}
                </View>
                <View style={styles.priceRow}>
                  <Text style={styles.planPrice}>
                    {product?.displayPrice || 'Price unavailable'}
                  </Text>
                  {product?.fullDisplayPrice ? (
                    <Text style={styles.planFullPrice}>
                      {product.fullDisplayPrice}
                    </Text>
                  ) : null}
                  {discount ? (
                    <View style={styles.discountPill}>
                      <Text style={styles.discountText}>{discount}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.planHint}>{copy.hint}</Text>
                <Text style={styles.planBenefits}>
                  Baby Name AI · Heritage, Vibe, and Premium collections
                </Text>
              </TouchableOpacity>
            );
          })}

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <TouchableOpacity
            style={[
              styles.cta,
              (!selectedProduct || busy || isPremium) && styles.ctaDisabled,
            ]}
            onPress={onPurchase}
            disabled={!selectedProduct || busy || isPremium}
            activeOpacity={0.9}
            accessibilityRole="button"
            accessibilityLabel={ctaLabel}>
            {purchasing ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.ctaText}>
                {isPremium ? 'Pro is active' : ctaLabel}
              </Text>
            )}
          </TouchableOpacity>

          {!billingEnabled ? (
            <Text style={styles.helperText}>
              Purchases stay unavailable until verification is configured.
            </Text>
          ) : null}

          <TouchableOpacity
            style={styles.restoreBtn}
            onPress={onRestore}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Restore purchases">
            {restoring ? (
              <ActivityIndicator color={T.colors.primary} />
            ) : (
              <Text style={styles.restoreText}>Restore Purchases</Text>
            )}
          </TouchableOpacity>

          {isPremium && entitlement?.planId !== 'lifetime' ? (
            <TouchableOpacity
              style={styles.manageBtn}
              onPress={() => {
                manageSubscription().catch(() => {
                  Alert.alert(
                    'Manage subscription',
                    'Open Google Play subscriptions to manage or cancel.',
                  );
                });
              }}>
              <Text style={styles.manageText}>Manage subscription</Text>
            </TouchableOpacity>
          ) : null}

          <Text style={styles.legal}>
            Payment is charged to your Google Play account. Subscriptions renew
            automatically unless cancelled at least 24 hours before the end of
            the current period. Lifetime Pro is a one-time purchase and does not
            renew. By continuing you agree to our Terms of Use and Privacy
            Policy.
          </Text>
          <View style={styles.legalLinks}>
            <TouchableOpacity
              onPress={() => {
                Linking.openURL(TERMS_OF_USE_URL).catch(() => {
                  Alert.alert('Terms of Use', TERMS_OF_USE_URL);
                });
              }}
              accessibilityRole="link"
              accessibilityLabel="Terms of Use">
              <Text style={styles.legalLink}>Terms of Use</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                Linking.openURL(PRIVACY_POLICY_URL).catch(() => {
                  Alert.alert('Privacy Policy', PRIVACY_POLICY_URL);
                });
              }}
              accessibilityRole="link"
              accessibilityLabel="Privacy Policy">
              <Text style={styles.legalLink}>Privacy Policy</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </ScrollView>
    </View>
  );
};

export default InAppPurchase;
