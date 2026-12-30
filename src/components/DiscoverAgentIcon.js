import React, {useEffect, useRef, useState} from 'react';
import {Animated, Easing, StyleSheet, View} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import Svg, {Circle, Ellipse, Path, Rect} from 'react-native-svg';

const DEFAULT_SIZE = 50;

/**
 * Looping Baby Name AI agent for the Discover header.
 * Original cute visor-robot mascot, animated so the feature is easy to notice.
 */
const DiscoverAgentIcon = ({size = DEFAULT_SIZE}) => {
  const focused = useIsFocused();
  const bob = useRef(new Animated.Value(0)).current;
  const sway = useRef(new Animated.Value(0)).current;
  const blinkTimerRef = useRef(null);
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    if (!focused) {
      bob.stopAnimation();
      sway.stopAnimation();
      bob.setValue(0);
      sway.setValue(0);
      setBlink(false);
      return undefined;
    }

    const bobLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, {
          toValue: 1,
          duration: 850,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(bob, {
          toValue: 0,
          duration: 850,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    const swayLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(sway, {
          toValue: 1,
          duration: 1300,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(sway, {
          toValue: 0,
          duration: 1300,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    bobLoop.start();
    swayLoop.start();

    const blinkTimer = setInterval(() => {
      setBlink(true);
      if (blinkTimerRef.current) {
        clearTimeout(blinkTimerRef.current);
      }
      blinkTimerRef.current = setTimeout(() => setBlink(false), 130);
    }, 2400);

    return () => {
      bobLoop.stop();
      swayLoop.stop();
      clearInterval(blinkTimer);
      if (blinkTimerRef.current) {
        clearTimeout(blinkTimerRef.current);
      }
    };
  }, [bob, focused, sway]);

  const translateY = bob.interpolate({
    inputRange: [0, 1],
    outputRange: [1.2, -3],
  });
  const rotate = sway.interpolate({
    inputRange: [0, 1],
    outputRange: ['-5deg', '5deg'],
  });

  return (
    <View style={[styles.wrap, {width: size, height: size}]} pointerEvents="none">
      <Animated.View
        style={[
          styles.stage,
          {width: size, height: size, transform: [{translateY}, {rotate}]},
        ]}>
        <Svg width={size} height={size} viewBox="0 0 72 72">
          <Ellipse cx="36" cy="66.5" rx="13" ry="2.6" fill="rgba(58,46,42,0.14)" />

          <Circle cx="20" cy="24" r="11" fill="#74A8F8" />
          <Circle cx="52" cy="24" r="11" fill="#74A8F8" />
          <Circle cx="36" cy="16" r="13" fill="#8EBBFF" />
          <Circle cx="24" cy="32" r="12" fill="#6AA3F5" />
          <Circle cx="48" cy="32" r="12" fill="#6AA3F5" />
          <Circle cx="36" cy="30" r="15" fill="#7EB0FF" />

          <Rect x="18" y="22" width="36" height="22" rx="9" fill="#1B2540" />
          {blink ? (
            <>
              <Rect x="26" y="32.4" width="8" height="2" rx="1" fill="#7EF0E4" />
              <Rect x="38" y="32.4" width="8" height="2" rx="1" fill="#7EF0E4" />
            </>
          ) : (
            <>
              <Path
                d="M26.2 33.6c1.6-2.8 6-2.8 7.6 0"
                stroke="#7EF0E4"
                strokeWidth="2.4"
                strokeLinecap="round"
                fill="none"
              />
              <Path
                d="M38.2 33.6c1.6-2.8 6-2.8 7.6 0"
                stroke="#7EF0E4"
                strokeWidth="2.4"
                strokeLinecap="round"
                fill="none"
              />
            </>
          )}

          <Rect x="14.5" y="44" width="8" height="14" rx="4" fill="#5B93EE" />
          <Rect x="49.5" y="44" width="8" height="14" rx="4" fill="#5B93EE" />
          <Rect x="23" y="43.5" width="26" height="16.5" rx="7" fill="#5B93EE" />
          <Path
            d="M31.2 50.2 L34.8 53 L31.2 55.8"
            stroke="#F4FBFF"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <Rect x="37" y="52.1" width="6" height="1.9" rx="0.9" fill="#F4FBFF" />

          <Rect x="26.5" y="58.5" width="6.4" height="6.2" rx="3" fill="#4E86E4" />
          <Rect x="39.1" y="58.5" width="6.4" height="6.2" rx="3" fill="#4E86E4" />
        </Svg>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: {},
});

export default DiscoverAgentIcon;
