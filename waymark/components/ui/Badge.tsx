import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { FONTS, RADIUS, SPACE, TYPE } from '@/constants/design';
import { signColorFor } from '@/constants/stateColors';
import { useColors } from '@/hooks/useTheme';

type BadgeProps = {
  label: string;
  /** 'state' fills with the state's sign color; 'era' is a gold-tinted outline. */
  variant?: 'state' | 'era' | 'neutral';
  /** Two-letter state code — only used by the 'state' variant. */
  state?: string | null;
};

/**
 * Small-caps pill used for the state and era labels that sit above every
 * marker name.
 */
export function Badge({ label, variant = 'neutral', state }: BadgeProps) {
  const c = useColors();

  const style =
    variant === 'state'
      ? {
          backgroundColor: signColorFor(state ?? label),
          borderColor: c.gold,
          color: c.gold,
        }
      : variant === 'era'
        ? { backgroundColor: c.goldDim, borderColor: c.borderG, color: c.gold }
        : { backgroundColor: 'transparent', borderColor: c.border, color: c.ink2 };

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: style.backgroundColor, borderColor: style.borderColor },
      ]}
    >
      <Text style={[styles.text, { color: style.color }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: SPACE.sm,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  text: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: TYPE.smallCaps,
    letterSpacing: TYPE.smallCaps * 0.1,
    textTransform: 'uppercase',
  },
});
