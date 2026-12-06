import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { useColors } from '@/hooks/useTheme';

const BAR_COUNT = 5;
const MIN_SCALE = 0.25;

/**
 * Five bars that rise and fall out of phase while TTS is speaking.
 *
 * Driven by the native animation driver so it keeps moving smoothly even while
 * the JS thread is busy running a proximity query.
 */
export function TtsWave({
  active,
  color,
  height = 18,
  barWidth = 2.5,
  gap = 3,
}: {
  active: boolean;
  color?: string;
  height?: number;
  barWidth?: number;
  gap?: number;
}) {
  const c = useColors();
  const tint = color ?? c.gold;
  const values = useRef(
    Array.from({ length: BAR_COUNT }, () => new Animated.Value(MIN_SCALE)),
  ).current;

  useEffect(() => {
    if (!active) {
      const settle = values.map((v) =>
        Animated.timing(v, {
          toValue: MIN_SCALE,
          duration: 180,
          useNativeDriver: true,
        }),
      );
      Animated.parallel(settle).start();
      return;
    }

    // Each bar gets its own period and offset so the group never pulses in unison.
    const loops = values.map((value, i) => {
      const duration = 420 + i * 90;
      const peak = i === 2 ? 1 : 0.6 + ((i * 37) % 40) / 100;
      return Animated.loop(
        Animated.sequence([
          Animated.delay(i * 70),
          Animated.timing(value, {
            toValue: peak,
            duration,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(value, {
            toValue: MIN_SCALE,
            duration,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
        ]),
      );
    });

    Animated.stagger(60, loops).start();
    return () => {
      for (const l of loops) l.stop();
    };
  }, [active, values]);

  return (
    <View style={[styles.row, { height, gap }]} accessibilityLabel={active ? 'Reading aloud' : undefined}>
      {values.map((value, i) => (
        <Animated.View
          key={i}
          style={{
            width: barWidth,
            height,
            borderRadius: barWidth / 2,
            backgroundColor: tint,
            opacity: active ? 1 : 0.35,
            transform: [{ scaleY: value }],
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});
