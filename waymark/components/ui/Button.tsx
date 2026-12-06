import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { FONTS, RADIUS, SPACE, TYPE } from '@/constants/design';
import { useColors } from '@/hooks/useTheme';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';

/**
 * Primary is the gold-filled call to action; secondary is a gold-keyline
 * surface; ghost is text-only. Sized generously — these get tapped one-handed
 * at speed.
 */
export function Button({
  label,
  onPress,
  variant = 'secondary',
  icon,
  disabled,
  loading,
  style,
  compact,
}: {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  icon?: React.ReactNode;
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
  compact?: boolean;
}) {
  const c = useColors();

  const palette: Record<ButtonVariant, { bg: string; border: string; fg: string }> = {
    primary: { bg: c.gold, border: c.gold, fg: c.bg },
    secondary: { bg: c.surf2, border: c.borderG, fg: c.gold },
    ghost: { bg: 'transparent', border: c.border, fg: c.ink2 },
  };
  const p = palette[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      onPress={disabled || loading ? undefined : onPress}
      style={({ pressed }) => [
        styles.base,
        compact && styles.compact,
        {
          backgroundColor: p.bg,
          borderColor: p.border,
          opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={p.fg} />
      ) : (
        <View style={styles.inner}>
          {icon}
          <Text style={[styles.label, { color: p.fg }]} numberOfLines={1}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 46,
    paddingHorizontal: SPACE.lg,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compact: { minHeight: 38, paddingHorizontal: SPACE.md },
  inner: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  label: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: TYPE.button,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
});
