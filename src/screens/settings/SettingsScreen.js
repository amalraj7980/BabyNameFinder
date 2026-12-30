import React, {useContext} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  StatusBar,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useFocusEffect} from '@react-navigation/native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import DeviceInfo from 'react-native-device-info';

import {Fonts} from '../../styles';
import {useTheme} from '../../theme';
import {rateAppFromSettings} from '../../services/rating/ratingService';
import {APP_DISPLAY_NAME, APP_VERSION} from '../../constants/appInfo';
import {AppContext} from '../../context/AppContext';

const SettingsScreen = ({navigation}) => {
  const insets = useSafeAreaInsets();
  const {colors} = useTheme();
  const {
    isPrime,
    locale: {locale},
  } = useContext(AppContext);

  const versionLabel = (() => {
    try {
      return DeviceInfo.getVersion();
    } catch {
      return APP_VERSION;
    }
  })();

  const surface = colors.card || colors.surface || colors.WHITE;
  const border = colors.border || colors.lightGray;
  const muted = colors.textLight || colors.tintGray;
  const faint = colors.textLighter || colors.placeholder;

  useFocusEffect(
    React.useCallback(() => {
      StatusBar.setHidden(false);
      StatusBar.setBarStyle(colors.statusBarStyle || 'dark-content', true);
      if (Platform.OS === 'android') {
        StatusBar.setTranslucent(true);
        StatusBar.setBackgroundColor('transparent', true);
      }
    }, [colors.statusBarStyle]),
  );

  return (
    <View
      style={[
        styles.root,
        {paddingTop: insets.top, backgroundColor: colors.background},
      ]}>
      <View style={styles.header}>
        <TouchableOpacity
          style={[
            styles.backBtn,
            {backgroundColor: surface, borderColor: border},
          ]}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={20} color={colors.textGray} />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={[styles.title, {color: colors.textGray}]}>Settings</Text>
          <Text style={[styles.subtitle, {color: muted}]}>Rating and plan</Text>
        </View>
        <TouchableOpacity
          style={[
            styles.planBadge,
            {
              backgroundColor: isPrime ? colors.primary : surface,
              borderColor: isPrime ? colors.primary : border,
            },
          ]}
          onPress={() => navigation.navigate('InAppPurchase')}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={isPrime ? 'PRO member' : 'FREE plan'}>
          <Ionicons
            name={isPrime ? 'diamond' : 'person-outline'}
            size={12}
            color={isPrime ? '#FFFFFF' : muted}
          />
          <Text
            style={[
              styles.planBadgeText,
              {color: isPrime ? '#FFFFFF' : muted},
            ]}>
            {isPrime ? 'PRO' : 'FREE'}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          {paddingBottom: Math.max(insets.bottom, 24) + 16},
        ]}
        showsVerticalScrollIndicator={false}>
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={() => navigation.navigate('InAppPurchase')}
          style={[
            styles.proCard,
            {
              backgroundColor: isPrime ? colors.primary : surface,
              borderColor: isPrime ? colors.primary : border,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={isPrime ? 'PRO member' : 'Open PRO'}>
          <View
            style={[
              styles.proIcon,
              {
                backgroundColor: isPrime
                  ? 'rgba(255,255,255,0.18)'
                  : colors.statusProcessingLight || 'rgba(193,123,116,0.12)',
              },
            ]}>
            <Ionicons
              name={isPrime ? 'diamond' : 'diamond-outline'}
              size={18}
              color={isPrime ? '#FFFFFF' : colors.primary}
            />
          </View>
          <View style={styles.proCopy}>
            <View style={styles.proTitleRow}>
              <Text
                style={[
                  styles.proTitle,
                  {color: isPrime ? '#FFFFFF' : colors.textGray},
                ]}>
                {isPrime ? 'PRO member' : 'Free plan'}
              </Text>
              <View
                style={[
                  styles.cardPlanBadge,
                  {
                    backgroundColor: isPrime
                      ? 'rgba(255,255,255,0.2)'
                      : colors.statusProcessingLight || 'rgba(193,123,116,0.12)',
                  },
                ]}>
                <Text
                  style={[
                    styles.cardPlanBadgeText,
                    {color: isPrime ? '#FFFFFF' : colors.primary},
                  ]}>
                  {isPrime ? 'PRO' : 'FREE'}
                </Text>
              </View>
            </View>
            <Text
              style={[
                styles.proDesc,
                {color: isPrime ? 'rgba(255,255,255,0.86)' : muted},
              ]}>
              {isPrime
                ? 'AI assistant and premium collections are unlocked'
                : 'Unlock AI assistant and premium features'}
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={16}
            color={isPrime ? '#FFFFFF' : faint}
          />
        </TouchableOpacity>

        <View
          style={[styles.card, {backgroundColor: surface, borderColor: border}]}>
          <TouchableOpacity
            style={styles.row}
            onPress={() => {
              void rateAppFromSettings();
            }}
            activeOpacity={0.75}>
            <View style={styles.rowLeft}>
              <View
                style={[
                  styles.iconWell,
                  {
                    backgroundColor:
                      colors.statusOrangeLight || 'rgba(215, 179, 122, 0.22)',
                  },
                ]}>
                <Ionicons
                  name="star"
                  size={16}
                  color={colors.statusOrange || '#B0893E'}
                />
              </View>
              <Text style={[styles.rowLabel, {color: colors.textGray}]}>
                Rate the app
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={faint} />
          </TouchableOpacity>
        </View>

        <Text style={[styles.footer, {color: faint}]}>
          {APP_DISPLAY_NAME}
          {' · '}v{versionLabel}
          {locale?.settingsHint ? `\n${locale.settingsHint}` : ''}
        </Text>
      </ScrollView>
    </View>
  );
};

const cardShadow = Platform.select({
  ios: {
    shadowColor: '#3A2E2A',
    shadowOffset: {width: 0, height: 8},
    shadowOpacity: 0.06,
    shadowRadius: 16,
  },
  android: {elevation: 3},
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 14,
    gap: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontFamily: Fonts.bold,
    fontSize: 26,
    lineHeight: 32,
  },
  subtitle: {
    marginTop: 2,
    fontFamily: Fonts.regular,
    fontSize: 13,
  },
  planBadge: {
    minWidth: 72,
    height: 34,
    borderRadius: 17,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderWidth: 1.5,
  },
  planBadgeText: {
    fontFamily: Fonts.bold,
    fontSize: 12,
    letterSpacing: 0.4,
  },
  content: {
    paddingHorizontal: 18,
  },
  proCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 14,
    gap: 12,
    ...cardShadow,
  },
  proIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proCopy: {
    flex: 1,
    minWidth: 0,
  },
  proTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  proTitle: {
    fontFamily: Fonts.bold,
    fontSize: 15,
  },
  cardPlanBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  cardPlanBadgeText: {
    fontFamily: Fonts.bold,
    fontSize: 10,
    letterSpacing: 0.4,
  },
  proDesc: {
    marginTop: 2,
    fontFamily: Fonts.regular,
    fontSize: 12,
    lineHeight: 16,
  },
  card: {
    borderRadius: 18,
    paddingHorizontal: 12,
    marginBottom: 14,
    borderWidth: 1,
    ...cardShadow,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    gap: 10,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    gap: 12,
  },
  iconWell: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: {
    fontFamily: Fonts.semibold,
    fontSize: 14,
  },
  footer: {
    textAlign: 'center',
    fontFamily: Fonts.medium,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },
});

export default SettingsScreen;
