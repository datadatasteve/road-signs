import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { FONTS, RADIUS, SPACE, TYPE } from '@/constants/design';
import { useColors } from '@/hooks/useTheme';
import { TtsWave } from '@/components/ui/TtsWave';

export type MicPipState = 'listening' | 'speaking' | 'idle';

function MicGlyph({ color }: { color: string }) {
  return (
    <Svg width={11} height={13} viewBox="0 0 11 13">
      <Rect x="3.5" y="0.5" width="4" height="7" rx="2" fill={color} />
      <Path
        d="M1.5 6.2a4 4 0 0 0 8 0M5.5 10.2v2.3"
        stroke={color}
        strokeWidth={1.1}
        strokeLinecap="round"
        fill="none"
      />
    </Svg>
  );
}

/**
 * The floating indicator that tells the driver, at a glance, whether the app is
 * talking or listening. Pulses only while the mic is actually open — a static
 * pip during TTS, so "is it listening?" is never ambiguous.
 */
export function MicPip({
  state,
  label,
}: {
  state: MicPipState;
  label?: string;
}) {
  const c = useColors();
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (state !== 'listening') {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [state, pulse]);

  if (state === 'idle') return null;

  const listening = state === 'listening';
  const text = label ?? (listening ? 'Listening' : 'Reading');

  return (
    <View
      style={[
        styles.pip,
        { backgroundColor: c.surf, borderColor: listening ? c.gold : c.borderG },
      ]}
    >
      {listening && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.ring,
            {
              borderColor: c.gold,
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
              transform: [
                { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) },
              ],
            },
          ]}
        />
      )}
      {listening ? <MicGlyph color={c.gold} /> : <TtsWave active height={12} barWidth={2} gap={2} />}
      <Text style={[styles.label, { color: c.gold }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    paddingHorizontal: SPACE.md,
    paddingVertical: SPACE.sm,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignSelf: 'center',
    overflow: 'visible',
  },
  ring: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: RADIUS.pill,
    borderWidth: 1.5,
  },
  label: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: TYPE.smallCaps,
    letterSpacing: TYPE.smallCaps * 0.1,
    textTransform: 'uppercase',
  },
});
