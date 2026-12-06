import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';

import { FONTS, RADIUS, SPACE, TYPE } from '@/constants/design';
import { METERS_PER_FOOT, METERS_PER_MILE } from '@/services/database';
import { useColors } from '@/hooks/useTheme';

/**
 * Formats a distance the way a driver reads it: feet up close, then tenths of a
 * mile, then whole miles once precision stops mattering.
 */
export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters)) return '—';
  const feet = meters / METERS_PER_FOOT;
  if (feet < 1000) return `${Math.round(feet / 10) * 10} ft`;
  const miles = meters / METERS_PER_MILE;
  if (miles < 10) return `${miles.toFixed(1)} mi`;
  return `${Math.round(miles)} mi`;
}

/** The little milepost glyph that sits inside the pill. */
function MilepostIcon({ color, size = 11 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 12 12">
      <Line x1="6" y1="4" x2="6" y2="11" stroke={color} strokeWidth={1.2} strokeLinecap="round" />
      <Rect x="2" y="1" width="8" height="4" rx="0.8" fill={color} />
    </Svg>
  );
}

export function DistancePill({
  meters,
  tone = 'default',
}: {
  meters: number;
  tone?: 'default' | 'gold';
}) {
  const c = useColors();
  const fg = tone === 'gold' ? c.gold : c.ink2;
  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: tone === 'gold' ? c.goldDim : 'transparent',
          borderColor: tone === 'gold' ? c.borderG : c.border,
        },
      ]}
    >
      <MilepostIcon color={fg} />
      <Text style={[styles.text, { color: fg }]}>{formatDistance(meters)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.xs,
    paddingHorizontal: SPACE.sm,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  text: {
    fontFamily: FONTS.bodyMedium,
    fontSize: TYPE.button,
    letterSpacing: 0.2,
  },
});
