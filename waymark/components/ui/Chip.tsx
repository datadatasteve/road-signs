import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { FONTS, RADIUS, SPACE, TYPE } from '@/constants/design';
import { useColors } from '@/hooks/useTheme';

/** Filter / selection chip. Shared by Explore and Alert Settings. */
export function Chip({
  label,
  selected,
  onPress,
  onDismiss,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  /** When supplied, the chip renders a trailing × and acts as a removable tag. */
  onDismiss?: () => void;
}) {
  const c = useColors();

  return (
    <Pressable
      accessibilityRole={onDismiss ? 'button' : 'checkbox'}
      accessibilityState={onDismiss ? undefined : { checked: !!selected }}
      accessibilityLabel={onDismiss ? `Remove ${label}` : label}
      onPress={onDismiss ?? onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? c.goldDim : 'transparent',
          borderColor: selected ? c.borderG : c.border,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <Text
        style={[
          styles.label,
          { color: selected ? c.gold : c.ink2, fontFamily: selected ? FONTS.bodySemiBold : FONTS.bodyMedium },
        ]}
        numberOfLines={1}
      >
        {label}
        {onDismiss ? '  ×' : ''}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: SPACE.md,
    paddingVertical: SPACE.sm,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    minHeight: 34,
    justifyContent: 'center',
  },
  label: { fontSize: TYPE.bodySm, letterSpacing: 0.2 },
});
