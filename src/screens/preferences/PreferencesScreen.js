import React, {useCallback, useContext, useEffect, useState} from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  Dimensions,
  Linking,
  Platform,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Ionicons from 'react-native-vector-icons/Ionicons';
import Toast from 'react-native-toast-message';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useFocusEffect} from '@react-navigation/native';

import {Fonts} from '../../styles';
import {DesignTokens as T} from '../../theme/designTokens';
import {AppContext} from '../../context/AppContext';
import {AuthContext} from '../../context/AuthContext';
import {applyAppStatusBar} from '../../components/AppStatusBar';
import {
  getDisplayName,
  setDisplayName,
  getGenderPrefs,
  setGenderPrefs,
  getStylePrefs,
  setStylePrefs,
} from '../../services/onboardingStorage';
import {logoutFirebase} from '../../services/auth.service';
import {resolveDisplayName} from '../../utils/profileDisplay';
import {getInstalledAppVersion} from '../../services/appUpdate';
import {rateAppFromSettings} from '../../services/rating/ratingService';
import {showAppAlert} from '../../components/AppAlert';
import {APP_DISPLAY_NAME, APP_VERSION} from '../../constants/appInfo';
import {
  NAME_STYLE_OPTIONS,
  isStyleLocked,
} from '../../constants/nameStyleOptions';

const {width: SCREEN_W} = Dimensions.get('window');
const H_PAD = 18;
const PREVIEW_GAP = 10;
const PREVIEW_W = (SCREEN_W - H_PAD * 2 - 32 - PREVIEW_GAP) / 2;
const PREVIEW_H = 188;

const C = T.colors;

const STYLE_OPTIONS = NAME_STYLE_OPTIONS;

const ACCOUNT_ROWS = [
  {
    key: 'aiAssistant',
    label: 'Baby Name AI',
    hint: 'Ask for names, meanings, and origins',
    icon: 'sparkles',
    color: C.primary,
    well: C.primaryFill,
  },
  {
    key: 'privacy',
    label: 'Privacy',
    hint: 'How your data is used',
    icon: 'lock-closed',
    color: '#3E8F62',
    well: 'rgba(152, 216, 170, 0.22)',
  },
  {
    key: 'terms',
    label: 'Terms of Use',
    hint: 'App rules and subscription terms',
    icon: 'document-text',
    color: '#B0893E',
    well: 'rgba(215, 179, 122, 0.22)',
  },
  {
    key: 'help',
    label: 'Help & Support',
    hint: 'Email the support team',
    icon: 'help-circle',
    color: C.primary,
    well: C.primaryFill,
  },
  {
    key: 'restore',
    label: 'Restore Purchases',
    hint: 'Recover Pro on this Google Play account',
    icon: 'refresh',
    color: C.primary,
    well: C.primaryFill,
  },
];

const StyleChip = ({label, selected, locked, onPress}) => (
  <TouchableOpacity
    activeOpacity={0.85}
    onPress={onPress}
    style={[styles.chip, selected && styles.chipOn, locked && styles.chipLocked]}>
    <Text
      style={[
        styles.chipText,
        selected && styles.chipTextOn,
        locked && styles.chipLockedText,
      ]}>
      {label}
    </Text>
    {locked ? (
      <Ionicons name="lock-closed" size={12} color={C.textHint} />
    ) : null}
  </TouchableOpacity>
);

const IconWell = ({name, color, well}) => (
  <View style={[styles.iconWell, {backgroundColor: well}]}>
    <Ionicons name={name} size={16} color={color} />
  </View>
);

const PreferencesScreen = ({navigation}) => {
  const insets = useSafeAreaInsets();
  const {discoverCardStyle, updateDiscoverCardStyle, isPrime} =
    useContext(AppContext);
  const {
    isUserLoggedin,
    email,
    displayName: authDisplayName,
    logoutUser,
    updateDisplayName,
  } = useContext(AuthContext);
  const [localName, setLocalName] = useState('');
  const [nameModal, setNameModal] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [boy, setBoy] = useState(true);
  const [girl, setGirl] = useState(true);
  const [stylesSelected, setStylesSelected] = useState(['classic']);
  const [appVersion, setAppVersion] = useState(APP_VERSION);

  const cardStyle = discoverCardStyle || 'detailed';
  const displayName = resolveDisplayName({
    localName,
    authDisplayName,
    isUserLoggedin,
  });

  const loadPrefs = useCallback(async () => {
    const [name, g, s] = await Promise.all([
      getDisplayName(),
      getGenderPrefs(),
      getStylePrefs(),
    ]);
    setLocalName(name || '');
    setBoy(!!g.boy);
    setGirl(!!g.girl);
    setStylesSelected(Array.isArray(s) && s.length ? s : ['classic']);
  }, []);

  useEffect(() => {
    loadPrefs();
  }, [loadPrefs, isUserLoggedin, authDisplayName, email]);

  useFocusEffect(
    useCallback(() => {
      applyAppStatusBar('dark-content');
      void loadPrefs();
    }, [loadPrefs]),
  );

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const version = await getInstalledAppVersion();
        if (mounted && version) {
          setAppVersion(version);
        }
      } catch (e) {
        // keep APP_VERSION fallback
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const persistGender = useCallback(async (nextBoy, nextGirl) => {
    setBoy(nextBoy);
    setGirl(nextGirl);
    await setGenderPrefs({boy: nextBoy, girl: nextGirl});
  }, []);

  const toggleStyle = useCallback(
    async id => {
      const opt = STYLE_OPTIONS.find(o => o.id === id);
      if (isStyleLocked(opt, isPrime)) {
        navigation.navigate('InAppPurchase');
        return;
      }
      setStylesSelected(prev => {
        const next = prev.includes(id)
          ? prev.filter(x => x !== id)
          : [...prev, id];
        const safe = next.length ? next : ['classic'];
        void setStylePrefs(safe);
        return safe;
      });
    },
    [isPrime, navigation],
  );

  const selectCardStyle = useCallback(
    async style => {
      await updateDiscoverCardStyle(style);
    },
    [updateDiscoverCardStyle],
  );

  const saveName = useCallback(async () => {
    const next = nameDraft.trim();
    try {
      if (updateDisplayName) {
        await updateDisplayName(next);
      } else {
        await setDisplayName(next);
      }
      setLocalName(next);
      setNameModal(false);
      Toast.show({type: 'success', text1: 'Name updated'});
    } catch (e) {
      showAppAlert('Could not update name', e?.message || 'Try again.');
    }
  }, [nameDraft, updateDisplayName]);

  const onAccountPress = useCallback(
    key => {
      if (key === 'login') {
        navigation.getParent()?.navigate('Auth') ?? navigation.navigate('Auth');
        return;
      }
      if (key === 'logout') {
        showAppAlert(
          'Log out',
          'You will return to guest mode. Cloud favorites stay on your account.',
          [
            {text: 'Cancel', style: 'cancel'},
            {
              text: 'Log out',
              style: 'destructive',
              onPress: async () => {
                try {
                  if (logoutUser) {
                    await logoutUser();
                  } else {
                    await logoutFirebase();
                  }
                  setLocalName('');
                  setNameDraft('');
                  Toast.show({type: 'success', text1: 'Logged out'});
                } catch (e) {
                  showAppAlert('Logout failed', e?.message || 'Try again.');
                }
              },
            },
          ],
        );
        return;
      }
      if (key === 'aiAssistant') {
        navigation.navigate(isPrime ? 'AiAssistant' : 'InAppPurchase');
        return;
      }
      if (key === 'privacy') {
        navigation.navigate('PrivacyPolicy');
        return;
      }
      if (key === 'terms') {
        navigation.navigate('TermsOfService');
        return;
      }
      if (key === 'help') {
        Linking.openURL('mailto:careermateai.support@gmail.com').catch(() => {
          showAppAlert('Help & Support', 'Email careermateai.support@gmail.com');
        });
        return;
      }
      if (key === 'restore') {
        navigation.navigate('InAppPurchase');
        return;
      }
      if (key === 'settings') {
        navigation.navigate('Settings');
        return;
      }
      if (key === 'rate') {
        void rateAppFromSettings();
      }
    },
    [navigation, logoutUser, isPrime],
  );

  const initial = (displayName || 'Y').charAt(0).toUpperCase();
  return (
    <View style={[styles.root, {paddingTop: insets.top}]}>
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text style={styles.screenTitle}>Preferences</Text>
          <Text style={styles.screenSub}>Names, account, and app settings</Text>
        </View>
        <TouchableOpacity
          style={[styles.proBadge, isPrime ? styles.proBadgeActive : styles.freeBadge]}
          onPress={() => navigation.navigate('InAppPurchase')}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={isPrime ? 'PRO member' : 'FREE plan'}>
          <Ionicons
            name={isPrime ? 'diamond' : 'person-outline'}
            size={12}
            color={isPrime ? '#FFFFFF' : C.textMuted}
          />
          <Text style={[styles.proBadgeText, isPrime ? styles.proBadgeTextOn : styles.freeBadgeText]}>
            {isPrime ? 'PRO' : 'FREE'}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          {paddingBottom: Math.max(insets.bottom, 12) + 28},
        ]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.profileCard}>
          <View style={styles.avatarGlow}>
            <LinearGradient
              colors={[C.primarySoft, C.primary]}
              start={{x: 0.15, y: 0}}
              end={{x: 0.9, y: 1}}
              style={styles.avatar}>
              <Text style={styles.avatarLetter}>{initial}</Text>
            </LinearGradient>
            {isPrime ? (
              <View style={styles.avatarProDot}>
                <Ionicons name="diamond" size={9} color="#FFFFFF" />
              </View>
            ) : null}
          </View>
          <View style={styles.profileCopy}>
            <View style={styles.profileNameRow}>
              <Text style={styles.profileName} numberOfLines={1}>
                {displayName}
              </Text>
              <View style={[styles.inlinePro, !isPrime && styles.inlineFree]}>
                <Text style={[styles.inlineProText, !isPrime && styles.inlineFreeText]}>
                  {isPrime ? 'PRO' : 'FREE'}
                </Text>
              </View>
            </View>
            {isUserLoggedin && email ? (
              <Text style={styles.profileEmail} numberOfLines={1}>
                {email}
              </Text>
            ) : (
              <Text style={styles.profileMeta}>Guest account</Text>
            )}
            <Text style={styles.profileMeta}>Swiping since August 2026</Text>
          </View>
          <TouchableOpacity
            style={styles.editBtn}
            onPress={() => {
              setNameDraft(displayName);
              setNameModal(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Edit name">
            <Ionicons name="create-outline" size={16} color={C.primary} />
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionTitle}>Name preferences</Text>
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>Names for</Text>
          <View style={styles.genderTrack}>
            <TouchableOpacity
              style={[styles.genderBtn, boy && styles.genderOn]}
              onPress={() => {
                if (boy && !girl) {
                  return;
                }
                persistGender(!boy, girl);
              }}
              activeOpacity={0.85}>
              <Ionicons
                name="male"
                size={15}
                color={boy ? '#FFFFFF' : C.blue}
              />
              <Text style={[styles.genderText, boy && styles.genderTextOn]}>
                Boy
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.genderBtn, girl && styles.genderOn]}
              onPress={() => {
                if (girl && !boy) {
                  return;
                }
                persistGender(boy, !girl);
              }}
              activeOpacity={0.85}>
              <Ionicons
                name="female"
                size={15}
                color={girl ? '#FFFFFF' : C.girl}
              />
              <Text style={[styles.genderText, girl && styles.genderTextOn]}>
                Girl
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.fieldLabel}>Free styles</Text>
          <View style={styles.chips}>
            {STYLE_OPTIONS.filter(opt => !opt.premium).map(opt => (
              <StyleChip
                key={opt.id}
                label={opt.label}
                locked={false}
                selected={stylesSelected.includes(opt.id)}
                onPress={() => toggleStyle(opt.id)}
              />
            ))}
          </View>

          <View style={styles.proStyleHead}>
            <Text style={[styles.fieldLabel, styles.proStyleLabel]}>
              Pro collections
            </Text>
            {!isPrime ? (
              <Text style={styles.proStyleHint}>Unlock with Pro</Text>
            ) : null}
          </View>
          {isPrime ? (
            <View style={styles.chips}>
              {STYLE_OPTIONS.filter(opt => opt.premium).map(opt => (
                <StyleChip
                  key={opt.id}
                  label={opt.label}
                  locked={false}
                  selected={stylesSelected.includes(opt.id)}
                  onPress={() => toggleStyle(opt.id)}
                />
              ))}
            </View>
          ) : (
            <View style={styles.lockedList}>
              {STYLE_OPTIONS.filter(opt => opt.premium).map((opt, index, arr) => (
                <TouchableOpacity
                  key={opt.id}
                  style={[
                    styles.lockedRow,
                    index !== arr.length - 1 && styles.lockedRowBorder,
                  ]}
                  onPress={() => toggleStyle(opt.id)}
                  activeOpacity={0.8}>
                  <Text style={styles.lockedRowText}>{opt.label}</Text>
                  <Ionicons name="lock-closed" size={13} color={C.textHint} />
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        <Text style={styles.sectionTitle}>Card style</Text>
        <View style={styles.card}>
          <View style={styles.previewRow}>
            <TouchableOpacity
              activeOpacity={0.92}
              onPress={() => selectCardStyle('detailed')}
              style={styles.previewCol}>
              <View
                style={[
                  styles.previewCard,
                  styles.previewDetailed,
                  cardStyle === 'detailed' && styles.previewActive,
                ]}>
                <Text style={styles.previewName}>Charlotte</Text>
                <View style={styles.previewPronRow}>
                  <Ionicons
                    name="volume-medium-outline"
                    size={13}
                    color={C.textMuted}
                  />
                  <Text style={styles.previewPron}>SHAR-lut</Text>
                </View>
                <View style={styles.previewBadge}>
                  <Text style={styles.previewBadgeText}>French</Text>
                </View>
                <Text style={styles.previewMeaning}>
                  Free woman — a feminine heir to Charlemagne's legacy
                </Text>
                <View style={styles.waveArea}>
                  <View style={styles.waveBack} />
                  <View style={styles.waveFront} />
                </View>
              </View>
              <View style={styles.styleMeta}>
                {cardStyle === 'detailed' ? (
                  <View style={styles.checkOn}>
                    <Ionicons name="checkmark" size={9} color="#FFF" />
                  </View>
                ) : (
                  <View style={styles.checkOff} />
                )}
                <Text
                  style={[
                    styles.styleName,
                    cardStyle === 'detailed' && styles.styleNameOn,
                  ]}>
                  Detailed
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.92}
              onPress={() => selectCardStyle('simple')}
              style={styles.previewCol}>
              <View
                style={[
                  styles.previewCard,
                  styles.previewSimple,
                  cardStyle === 'simple' && styles.previewActive,
                ]}>
                <View style={styles.previewSimpleBadge}>
                  <Text style={styles.previewSimpleBadgeText}>Boy</Text>
                </View>
                <Text style={styles.previewNameSimple}>Oliver</Text>
                <Text style={styles.previewMeaningSimple}>
                  Olive tree, peace
                </Text>
              </View>
              <View style={styles.styleMeta}>
                {cardStyle === 'simple' ? (
                  <View style={styles.checkOn}>
                    <Ionicons name="checkmark" size={9} color="#FFF" />
                  </View>
                ) : (
                  <View style={styles.checkOff} />
                )}
                <Text
                  style={[
                    styles.styleName,
                    cardStyle === 'simple' && styles.styleNameOn,
                  ]}>
                  Simple
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Account</Text>
        <View style={styles.listCard}>
          {isUserLoggedin ? (
            <View style={[styles.accountRow, styles.accountRowBorder]}>
              <View style={styles.accountLeft}>
                <IconWell name="person" color="#4C7D9A" well="rgba(94, 194, 215, 0.16)" />
                <View style={styles.accountCopy}>
                  <Text style={styles.accountLabel}>
                    {displayName || 'Account'}
                  </Text>
                  {email ? (
                    <Text style={styles.accountEmail}>{email}</Text>
                  ) : null}
                </View>
              </View>
            </View>
          ) : (
            <TouchableOpacity
              style={[styles.accountRow, styles.accountRowBorder]}
              onPress={() => onAccountPress('login')}
              activeOpacity={0.75}>
              <View style={styles.accountLeft}>
                <IconWell
                  name="person-circle"
                  color="#4C7D9A"
                  well="rgba(94, 194, 215, 0.16)"
                />
                <View style={styles.accountCopy}>
                  <Text style={styles.accountLabel}>Login / Sign Up</Text>
                  <Text style={styles.accountHint}>Save favorites across devices</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={C.textTertiary} />
            </TouchableOpacity>
          )}
          {ACCOUNT_ROWS.map((row, index) => (
            <TouchableOpacity
              key={row.key}
              style={[
                styles.accountRow,
                index !== ACCOUNT_ROWS.length - 1 && styles.accountRowBorder,
              ]}
              onPress={() => onAccountPress(row.key)}
              activeOpacity={0.75}>
              <View style={styles.accountLeft}>
                <IconWell name={row.icon} color={row.color} well={row.well} />
                <View style={styles.accountCopy}>
                  <Text style={styles.accountLabel}>{row.label}</Text>
                  <Text style={styles.accountHint}>{row.hint}</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={C.textTertiary} />
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.sectionTitle}>App</Text>
        <View style={styles.appCard}>
          <TouchableOpacity
            style={[styles.appRow, styles.accountRowBorder]}
            onPress={() => onAccountPress('rate')}
            activeOpacity={0.75}>
            <View style={styles.accountLeft}>
              <IconWell name="star" color="#B0893E" well="rgba(215, 179, 122, 0.22)" />
              <Text style={styles.accountLabel}>Rate the app</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={C.textTertiary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.appRow}
            onPress={() => onAccountPress('settings')}
            activeOpacity={0.75}>
            <View style={styles.accountLeft}>
              <IconWell name="settings-outline" color={C.primary} well={C.primaryFill} />
              <Text style={styles.accountLabel}>Settings</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={C.textTertiary} />
          </TouchableOpacity>
        </View>

        {isUserLoggedin ? (
          <TouchableOpacity
            style={styles.logoutBtn}
            onPress={() => onAccountPress('logout')}
            activeOpacity={0.88}
            accessibilityRole="button"
            accessibilityLabel="Log out">
            <Ionicons name="log-out-outline" size={18} color={C.primary} />
            <Text style={styles.logoutBtnText}>Log out</Text>
          </TouchableOpacity>
        ) : null}

        <Text
          style={styles.versionLabel}
          accessibilityRole="text"
          accessibilityLabel={`${APP_DISPLAY_NAME} version ${appVersion}`}>
          {APP_DISPLAY_NAME} · v{appVersion}
        </Text>
      </ScrollView>

      <Modal visible={nameModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Your name</Text>
            <TextInput
              value={nameDraft}
              onChangeText={setNameDraft}
              placeholder="Your name"
              placeholderTextColor={C.textHint}
              style={styles.modalInput}
              autoFocus
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalBtn}
                onPress={() => setNameModal(false)}>
                <Text style={styles.modalCancel}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalBtn} onPress={saveName}>
                <Text style={styles.modalOk}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
    backgroundColor: C.background,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: H_PAD,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 12,
  },
  headerText: {
    flex: 1,
  },
  screenTitle: {
    fontFamily: Fonts.bold,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.4,
    color: C.text,
  },
  screenSub: {
    marginTop: 2,
    fontFamily: Fonts.regular,
    fontSize: 13,
    color: C.textMuted,
  },
  proBadge: {
    minWidth: 72,
    height: 34,
    borderRadius: 17,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: C.surface,
    borderWidth: 1.5,
    borderColor: C.primarySoft,
  },
  proBadgeActive: {
    backgroundColor: C.primary,
    borderColor: C.primary,
  },
  proBadgeText: {
    fontFamily: Fonts.bold,
    fontSize: 12,
    color: C.primary,
    letterSpacing: 0.4,
  },
  proBadgeTextOn: {
    color: '#FFFFFF',
  },
  freeBadge: {
    borderColor: C.border,
    backgroundColor: C.surfacePeach,
  },
  freeBadgeText: {
    color: C.textMuted,
  },
  content: {
    paddingHorizontal: H_PAD,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.surface,
    borderRadius: 22,
    padding: 16,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: C.border,
    ...cardShadow,
  },
  avatarGlow: {
    marginRight: 14,
    borderRadius: 32,
    position: 'relative',
  },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    fontFamily: Fonts.bold,
    fontSize: 24,
    color: '#FFFFFF',
  },
  avatarProDot: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: C.primary,
    borderWidth: 2,
    borderColor: C.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileCopy: {
    flex: 1,
    minWidth: 0,
  },
  profileNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  profileName: {
    flexShrink: 1,
    fontFamily: Fonts.bold,
    fontSize: 18,
    lineHeight: 24,
    color: C.text,
  },
  profileEmail: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: C.textMuted,
    marginTop: 2,
  },
  inlinePro: {
    backgroundColor: C.primary,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  inlineProText: {
    fontFamily: Fonts.bold,
    fontSize: 10,
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  inlineFree: {
    backgroundColor: C.surfacePeach,
    borderWidth: 1,
    borderColor: C.border,
  },
  inlineFreeText: {
    color: C.textMuted,
  },
  profileMeta: {
    marginTop: 2,
    fontFamily: Fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: C.textMuted,
  },
  editBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: C.primaryFill,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  sectionTitle: {
    marginBottom: 8,
    marginLeft: 4,
    fontFamily: Fonts.semibold,
    fontSize: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: C.textMuted,
  },
  card: {
    backgroundColor: C.surface,
    borderRadius: 22,
    padding: 16,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: C.border,
    ...cardShadow,
  },
  listCard: {
    backgroundColor: C.surface,
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingVertical: 4,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: C.border,
    ...cardShadow,
  },
  fieldLabel: {
    fontFamily: Fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: C.textMuted,
    marginBottom: 8,
  },
  genderTrack: {
    flexDirection: 'row',
    backgroundColor: C.primaryMuted,
    borderRadius: 16,
    padding: 4,
    gap: 4,
    marginBottom: 16,
  },
  genderBtn: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  genderOn: {
    backgroundColor: C.primary,
  },
  genderText: {
    fontFamily: Fonts.semibold,
    fontSize: 14,
    color: C.text,
  },
  genderTextOn: {
    color: '#FFFFFF',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.primarySoft,
    backgroundColor: C.surfacePeach,
  },
  chipOn: {
    backgroundColor: C.primary,
    borderColor: C.primary,
  },
  chipLocked: {
    backgroundColor: C.background,
    borderColor: C.border,
  },
  chipText: {
    fontFamily: Fonts.semibold,
    fontSize: 12,
    color: C.text,
  },
  chipTextOn: {
    color: '#FFFFFF',
  },
  chipLockedText: {
    color: C.textHint,
  },
  proStyleHead: {
    marginTop: 16,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  proStyleLabel: {
    marginBottom: 0,
  },
  proStyleHint: {
    fontFamily: Fonts.medium,
    fontSize: 11,
    color: C.primary,
  },
  lockedList: {
    backgroundColor: C.surfacePeach,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: C.border,
  },
  lockedRow: {
    minHeight: 40,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  lockedRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.border,
  },
  lockedRowText: {
    fontFamily: Fonts.semibold,
    fontSize: 13,
    color: C.textHint,
  },
  appCard: {
    backgroundColor: C.surface,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 2,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: C.border,
    ...cardShadow,
  },
  appRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    gap: 10,
  },
  previewRow: {
    flexDirection: 'row',
    gap: PREVIEW_GAP,
  },
  previewCol: {
    width: PREVIEW_W,
  },
  previewCard: {
    width: PREVIEW_W,
    height: PREVIEW_H,
    backgroundColor: C.surfacePeach,
    borderRadius: 18,
    paddingTop: 16,
    paddingHorizontal: 10,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: C.border,
  },
  previewDetailed: {
    paddingBottom: 36,
  },
  previewActive: {
    borderColor: C.primary,
    backgroundColor: C.surface,
  },
  previewSimple: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 0,
    paddingBottom: 8,
  },
  previewName: {
    fontFamily: Fonts.bold,
    fontSize: 18,
    lineHeight: 22,
    color: C.text,
    textAlign: 'center',
    marginBottom: 4,
  },
  previewNameSimple: {
    fontFamily: Fonts.bold,
    fontSize: 22,
    lineHeight: 26,
    color: C.text,
    textAlign: 'center',
    marginBottom: 6,
  },
  previewSimpleBadge: {
    backgroundColor: C.primaryFill,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    marginBottom: 10,
  },
  previewSimpleBadgeText: {
    fontFamily: Fonts.semibold,
    fontSize: 10,
    color: C.primary,
    letterSpacing: 0.3,
  },
  previewPronRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    marginBottom: 6,
  },
  previewPron: {
    fontFamily: Fonts.medium,
    fontSize: 10,
    color: C.textMuted,
  },
  previewBadge: {
    alignSelf: 'center',
    backgroundColor: C.primary,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginBottom: 8,
  },
  previewBadgeText: {
    color: '#FFF',
    fontFamily: Fonts.semibold,
    fontSize: 9,
  },
  previewMeaning: {
    fontFamily: Fonts.regular,
    fontSize: 10,
    lineHeight: 14,
    color: C.textMuted,
    textAlign: 'center',
    paddingHorizontal: 4,
  },
  previewMeaningSimple: {
    marginTop: 2,
    fontFamily: Fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: C.textMuted,
    textAlign: 'center',
  },
  waveArea: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 34,
    overflow: 'hidden',
  },
  waveBack: {
    position: 'absolute',
    left: -20,
    right: -10,
    bottom: 0,
    height: 26,
    borderTopLeftRadius: 60,
    borderTopRightRadius: 40,
    backgroundColor: C.primarySoft,
    opacity: 0.55,
  },
  waveFront: {
    position: 'absolute',
    left: -30,
    right: 20,
    bottom: 0,
    height: 18,
    borderTopLeftRadius: 50,
    borderTopRightRadius: 30,
    backgroundColor: C.primary,
    opacity: 0.85,
  },
  styleMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
  },
  checkOn: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: C.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOff: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: C.primarySoft,
  },
  styleName: {
    fontFamily: Fonts.semibold,
    fontSize: 12,
    color: C.textMuted,
  },
  styleNameOn: {
    color: C.primary,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    gap: 10,
  },
  accountRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.border,
  },
  accountLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    minWidth: 0,
  },
  accountCopy: {
    flex: 1,
    minWidth: 0,
  },
  iconWell: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountLabel: {
    fontFamily: Fonts.semibold,
    fontSize: 14,
    color: C.text,
  },
  accountHint: {
    marginTop: 1,
    fontFamily: Fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: C.textMuted,
  },
  accountEmail: {
    marginTop: 2,
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: C.textMuted,
  },
  logoutBtn: {
    marginBottom: 8,
    minHeight: 52,
    borderRadius: 16,
    backgroundColor: C.surface,
    borderWidth: 1.5,
    borderColor: C.primarySoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    ...cardShadow,
  },
  logoutBtnText: {
    fontFamily: Fonts.bold,
    fontSize: 15,
    color: C.primary,
  },
  versionLabel: {
    marginTop: 4,
    marginBottom: 8,
    textAlign: 'center',
    fontFamily: Fonts.medium,
    fontSize: 12,
    color: C.textHint,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(58,46,42,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    backgroundColor: C.surface,
    borderRadius: 20,
    paddingTop: 18,
    paddingHorizontal: 16,
    paddingBottom: 4,
  },
  modalTitle: {
    fontFamily: Fonts.bold,
    fontSize: 16,
    color: C.text,
    marginBottom: 12,
    textAlign: 'center',
  },
  modalInput: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 17,
    fontFamily: Fonts.bold,
    textAlign: 'center',
    color: C.text,
    marginBottom: 12,
    backgroundColor: C.surfacePeach,
  },
  modalActions: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.border,
  },
  modalBtn: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
  },
  modalCancel: {
    color: C.textMuted,
    fontFamily: Fonts.semibold,
    fontSize: 14,
  },
  modalOk: {
    color: C.primary,
    fontFamily: Fonts.bold,
    fontSize: 14,
  },
});

export default PreferencesScreen;
