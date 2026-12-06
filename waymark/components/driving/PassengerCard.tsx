import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FONTS, RADIUS, SMALL_CAPS, SPACE, TYPE } from '@/constants/design';
import { MarkerPin } from '@/components/map/MarkerPin';
import { TtsWave } from '@/components/ui/TtsWave';
import { formatDistance } from '@/components/ui/DistancePill';
import { useColors } from '@/hooks/useTheme';
import type { MarkerWithDistance } from '@/services/database';

/**
 * Screen 4's companion card. It stays on screen inside Waymark while Google
 * Maps or Waze does the actual turn-by-turn in another app — the user flips
 * back here for the marker's story, not for directions.
 */
export function PassengerCard({
  marker,
  speaking,
  onOpenDetail,
  onEnd,
}: {
  marker: MarkerWithDistance;
  speaking: boolean;
  onOpenDetail: () => void;
  onEnd: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: c.surf,
          borderTopColor: c.gold,
          paddingBottom: insets.bottom + SPACE.lg,
        },
      ]}
    >
      <View style={styles.row}>
        <View style={[styles.thumb, { backgroundColor: c.surf2, borderColor: c.borderG }]}>
          <MarkerPin state={marker.state} scale={1.35} />
        </View>

        <Pressable onPress={onOpenDetail} style={styles.body} accessibilityRole="button">
          <Text style={[styles.eyebrow, { color: c.sage }]}>Navigation active</Text>
          <Text style={[styles.name, { color: c.ink }]} numberOfLines={2}>
            {marker.name}
          </Text>
          <Text style={[styles.eta, { color: c.ink2 }]}>
            Arriving in {formatDistance(marker.distance_m)}
          </Text>
        </Pressable>

        <View style={styles.right}>
          <TtsWave active={speaking} height={20} />
        </View>
      </View>

      <Pressable onPress={onEnd} accessibilityRole="button" hitSlop={8}>
        <Text style={[styles.end, { color: c.ink3 }]}>End companion mode</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 1.5,
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
    paddingHorizontal: SPACE.xl,
    paddingTop: SPACE.lg,
    gap: SPACE.md,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE.lg },
  thumb: {
    width: 52,
    height: 52,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: 3 },
  eyebrow: SMALL_CAPS,
  name: { fontFamily: FONTS.displayMedium, fontSize: 19, lineHeight: 24 },
  eta: { fontFamily: FONTS.body, fontSize: TYPE.bodySm },
  right: { width: 30, alignItems: 'flex-end' },
  end: { fontFamily: FONTS.bodyMedium, fontSize: TYPE.smallCaps + 1, textAlign: 'center', letterSpacing: 0.3 },
});
