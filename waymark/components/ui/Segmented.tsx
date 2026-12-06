import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FONTS, RADIUS, SPACE, TYPE } from '@/constants/design';
import { useColors } from '@/hooks/useTheme';

/** Segmented control used for alert distances, travel mode, and theme. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ id: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
}) {
  const c = useColors();
  return (
    <View style={[styles.segmented, { borderColor: c.border }]}>
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <Pressable
            key={opt.id}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={opt.label}
            onPress={() => onChange(opt.id)}
            style={[styles.segment, active && { backgroundColor: c.goldDim, borderColor: c.borderG }]}
          >
            <Text
              style={[
                styles.label,
                {
                  color: active ? c.gold : c.ink2,
                  fontFamily: active ? FONTS.bodySemiBold : FONTS.bodyMedium,
                },
              ]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  segmented: { flexDirection: 'row', gap: SPACE.xs, borderRadius: RADIUS.md, padding: 3, borderWidth: 1 },
  segment: {
    flex: 1,
    minHeight: 38,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACE.sm,
  },
  label: { fontSize: TYPE.button, letterSpacing: 0.3 },
});
