import React, {
  createContext,
  useEffect,
  useState,
  useMemo,
  useCallback,
} from 'react';
import {I18nManager} from 'react-native';
import RNRestart from 'react-native-restart';
import Storage from '../util/Storage'; // Use 'storage' instead of 'Storage'
import {
  getCardStyle as loadCardStyle,
  setCardStyle as persistCardStyle,
} from '../services/onboardingStorage';
import DeviceInfo from 'react-native-device-info';

import en from '../locale/en.json';
import ar from '../locale/ar.json';

import 'moment/locale/ar';
import 'moment/locale/en-in';

export const AppContext = createContext();

const LOCALES = [
  {lan: 'English', locale: en, rtl: false, code: 'en'},
  {lan: 'عربى', locale: ar, rtl: true, code: 'ar'},
];

export const AppContextProvider = ({children}) => {
  const [languages, setLanguages] = useState();
  const [locale, setLocale] = useState(LOCALES[0]);
  const [countryCode] = useState('91');

  const [likeCount, setLikeCount] = useState(0);
  const [dislikeCount, setDislikeCount] = useState(0);
  const [isUndoEnabled, setIsUndoEnabled] = useState(false);

  const [seachfilterDataWholeNames, setSeachfilterDataWholeNames] = useState({
    firstLetter: '',
    lastLetter: '',
    gender: 'all',
    contains: '',
    compoundLetter: false,
  });
  const [dislikeFilterScreen, setDislikeFilterScreen] = useState({
    firstLetter: '',
    lastLetter: '',
    gender: 'all',
    contains: '',
    compoundLetter: false,
  });
  const [likeFilterScreen, setLikeFilterScreen] = useState({
    firstLetter: '',
    lastLetter: '',
    gender: 'all',
    contains: '',
    compoundLetter: false,
  });
  const [mainSeachfilterData, setMainSeachfilterData] = useState({
    firstLetter: '',
    lastLetter: '',
    gender: 'all',
    contains: '',
    compoundLetter: false,
  });

  const [seachfilterData, setSeachfilterData] = useState({
    firstLetter: '',
    lastLetter: '',
    gender: 'all',
    contains: '',
    originQuery: '',
    nameLength: 'all',
    style: 'all',
    compoundLetter: false,
    origins: [],
    search: false,
  });
  const [discoverFilterBusy, setDiscoverFilterBusy] = useState(false);
  const [isPrime, setIsPrime] = useState(false); // Initialize to false
  const [swipeBlocked, setSwipeBlocked] = useState(false);
  const [deviceId, setDeviceId] = useState();
  const [babyNamesCount, setBabyNamesCount] = useState();
  const [discoverCardStyle, setDiscoverCardStyleState] =
    useState('detailed');

  const updateDiscoverCardStyle = useCallback(async style => {
    const next = style === 'simple' ? 'simple' : 'detailed';
    setDiscoverCardStyleState(next);
    await persistCardStyle(next);
  }, []);

  const getDeviceId = async () => {
    const deviceId = await DeviceInfo.getUniqueId();
    setDeviceId(deviceId);
    if (deviceId) {
      let DeviceId = await Storage.setDeviceId(deviceId);
    }
  };

  // const getDeviceId = async () => {
  //   try {
  //     let deviceId = await Storage.getDeviceId(); // First try to get the deviceId from storage
  //     if (!deviceId) {
  //       // If not found in storage, get it from DeviceInfo and then store it
  //       deviceId = await DeviceInfo.getUniqueId();
  //       await Storage.setDeviceId(deviceId);
  //     }
  //     setDeviceId(deviceId);
  //   } catch (error) {
  //     console.log('Error in getting Device ID:', error);
  //   }
  // };
  useEffect(() => {
    getDeviceId();
    const loadCardStyleFromStorage = async () => {
      try {
        const style = await loadCardStyle();
        setDiscoverCardStyleState(style === 'simple' ? 'simple' : 'detailed');
      } catch (error) {
        console.error('Error loading card style from storage:', error);
      }
    };

    loadCardStyleFromStorage();
  }, []);

  useEffect(() => {
    const {
      subscribeReactions,
      hydrateReactionsStore,
      getReactionsSnapshot,
    } = require('../store/reactionsStore');
    const snap = getReactionsSnapshot();
    setLikeCount(snap.likeCount);
    setDislikeCount(snap.dislikeCount);
    void hydrateReactionsStore();
    return subscribeReactions(next => {
      setLikeCount(next.likeCount);
      setDislikeCount(next.dislikeCount);
    });
  }, []);
  /** This function is used to load owner languages */
  const loadLocale = async () => {
    try {
      let localeFromStorage = await Storage.getLocale();
      let _locale = LOCALES.find(item => item?.lan === localeFromStorage?.lan);
      setLocale(_locale ?? LOCALES[0]);
    } catch (e) {
      changeLocale(LOCALES[0]?.lan);
    }
  };

  /** This is used for app should be restart accordingly to change the language*/
  const languageRestart = async rtl => {
    if (rtl) {
      if (!I18nManager.isRTL) {
        I18nManager.forceRTL(true);
      }
    } else {
      if (I18nManager.isRTL) {
        I18nManager.forceRTL(false);
      }
    }
    RNRestart.Restart();
  };

  useEffect(() => {
    let _languages = LOCALES.map(item => {
      let {lan, rtl, code} = item;
      return {lan, rtl, code};
    });
    setLanguages(_languages);
    loadLocale();
  }, []);

  /*This function is used to change owner language*/
  const changeLocale = useCallback(async lan => {
    let _locale = LOCALES.find(item => item?.lan === lan);
    await Storage.setLocale({
      lan: _locale?.lan,
      rtl: _locale?.rtl,
      code: _locale?.code,
    });
    setLocale(_locale);
    languageRestart(_locale?.rtl ?? LOCALES[0].rtl);
  }, []);

  const value = useMemo(
    () => ({
      locale,
      languages,
      countryCode,
      changeLocale,
      seachfilterDataWholeNames,
      setSeachfilterDataWholeNames,
      seachfilterData,
      setSeachfilterData,
      discoverFilterBusy,
      setDiscoverFilterBusy,
      mainSeachfilterData,
      setMainSeachfilterData,
      likeCount,
      dislikeCount,
      setLikeCount,
      setDislikeCount,
      isPrime,
      setIsPrime,
      setIsUndoEnabled,
      isUndoEnabled,
      dislikeFilterScreen,
      setDislikeFilterScreen,
      likeFilterScreen,
      setLikeFilterScreen,
      swipeBlocked,
      setSwipeBlocked,
      deviceId,
      setDeviceId,
      babyNamesCount,
      setBabyNamesCount,
      discoverCardStyle,
      updateDiscoverCardStyle,
    }),
    [
      locale,
      languages,
      countryCode,
      seachfilterDataWholeNames,
      seachfilterData,
      discoverFilterBusy,
      mainSeachfilterData,
      likeCount,
      dislikeCount,
      isPrime,
      isUndoEnabled,
      dislikeFilterScreen,
      likeFilterScreen,
      swipeBlocked,
      deviceId,
      babyNamesCount,
      discoverCardStyle,
      updateDiscoverCardStyle,
      changeLocale,
    ],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};
