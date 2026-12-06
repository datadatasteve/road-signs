import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { FONTS, RADIUS, SPACE, TYPE } from '@/constants/design';
import { useColors } from '@/hooks/useTheme';
import type { DrivingMode } from '@/hooks/useDrivingMode';

/**
 * Shows whether the app will speak on its own, and lets the user say otherwise.
 *
 * Driving mode changes the app's behaviour more than any other state — it is
 * the difference between silence and unprompted audio — so it is never left
 * purely to inference. Tapping cycles Auto → On → Off.
 */
export function DrivingToggle({ mode }: { mode: DrivingMode }) {
  const c = useColors();
  const { isDriving, override, setOverride, speedMph, detected } = mode;

  const next = override === 'auto' ? 'on' : override === 'on' ? 'off' : 'auto';

  const label =
    override === 'on' ? 'Driving · on'
      : override === 'off' ? 'Driving · off'
      : isDriving ? 'Driving' : 'Browsing';

  const hint =
    override !== 'auto' ? 'Set by you'
      : detected && speedMph !== null ? `${Math.round(speedMph)} mph`
      : speedMph === null ? 'No speed signal'
      : 'Stopped';

  return (
    <Pressable
      onPress={() => setOverride(next)}
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${hint}. Tap to change.`}
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: isDriving ? c.goldDim : c.surf,
          borderColor: isDriving ? c.gold : c.border,
          opacity: pressed ? 0.75 : 1,
        },
      ]}
    >
      <Svg width={14} height={14} viewBox="0 0 20 20">
        {isDriving ? (
          <Path
            d="M3 12.5h14M4.5 12.5l1.3-4.2A2 2 0 0 1 7.7 7h4.6a2 2 0 0 1 1.9 1.3l1.3 4.2M5.5 15.5v1M14.5 15.5v1"
            stroke={c.gold}
            strokeWidth={1.4}
            strokeLinecap="round"
            fill="none"
          />
        ) : (
          <>
            <Circle cx="10" cy="10" r="6.5" stroke={c.ink2} strokeWidth={1.4} fill="none" />
            <Path d="m12.6 7.4-1.5 4.2-4.2 1.5 1.5-4.2z" fill={c.ink2} />
          </>
        )}
      </Svg>
      <View>
        <Text style={[styles.label, { color: isDriving ? c.gold : c.ink2 }]}>{label}</Text>
        <Text style={[styles.hint, { color: c.ink3 }]}>{hint}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    paddingHorizontal: SPACE.md,
    paddingVertical: 6,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    ...Platform.select({
      android: { elevation: 4 },
      default: {
        shadowColor: '#000',
        shadowOpacity: 0.3,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
      },
    }),
  },
  label: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: TYPE.smallCaps,
    letterSpacing: TYPE.smallCaps * 0.1,
    textTransform: 'uppercase',
  },
  hint: { fontFamily: FONTS.body, fontSize: 9, marginTop: 1 },
});
