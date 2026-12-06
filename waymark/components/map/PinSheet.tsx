import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FONTS, RADIUS, SPACE, TYPE } from '@/constants/design';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DistancePill } from '@/components/ui/DistancePill';
import { MicPip } from '@/components/ui/MicPip';
import { useColors } from '@/hooks/useTheme';
import type { MarkerWithDistance } from '@/services/database';

/** Trims a long inscription to the 2–3 sentence preview the sheet shows. */
export function excerpt(text: string | null | undefined, sentences = 3): string {
  if (!text) return 'No inscription text has been recorded for this marker yet.';
  const parts = text.trim().match(/[^.!?]+[.!?]*/g);
  if (!parts) return text.trim();
  const out = parts.slice(0, sentences).join('').trim();
  return out.length < text.trim().length ? `${out}` : out;
}

export type PinSheetProps = {
  marker: MarkerWithDistance | null;
  onClose: () => void;
  onFullDetail: (marker: MarkerWithDistance) => void;
  onNavigate: (marker: MarkerWithDistance) => void;
  onToggleSave: (marker: MarkerWithDistance) => void;
  saved: boolean;
  /** True while THIS marker is being read aloud. */
  speaking?: boolean;
  /** Starts or stops read-aloud. Audio here is always user-initiated. */
  onToggleListen: (marker: MarkerWithDistance) => void;
};

/**
 * Screen 1's bottom sheet — roughly a quarter of the screen, sliding up over
 * the map when a pin is selected.
 */
export function PinSheet({
  marker,
  onClose,
  onFullDetail,
  onNavigate,
  onToggleSave,
  saved,
  speaking = false,
  onToggleListen,
}: PinSheetProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const slide = useRef(new Animated.Value(0)).current;
  // The sheet has to outlive `marker` going null, or the slide-down never
  // renders — it would just blink out of existence.
  const [shown, setShown] = useState(marker);

  useEffect(() => {
    if (marker) setShown(marker);
    Animated.timing(slide, {
      toValue: marker ? 1 : 0,
      duration: marker ? 280 : 200,
      easing: marker ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !marker) setShown(null);
    });
  }, [marker, slide]);

  const sheetMarker = marker ?? shown;
  if (!sheetMarker) return null;

  return (
    <>
      {speaking && marker && (
        <View style={[styles.pipHolder, { top: insets.top + SPACE.md }]} pointerEvents="none">
          <MicPip state="speaking" />
        </View>
      )}
      {/* Browsing the map never starts audio on its own — see useDrivingMode. */}

      <Animated.View
        style={[
          styles.sheet,
          {
            backgroundColor: c.surf,
            borderColor: c.borderG,
            paddingBottom: insets.bottom + SPACE.lg,
            transform: [
              { translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [400, 0] }) },
            ],
            opacity: slide,
          },
        ]}
      >
        <Pressable onPress={onClose} accessibilityLabel="Close" style={styles.grabberHit}>
          <View style={[styles.grabber, { backgroundColor: c.ink3 }]} />
        </Pressable>

        <View style={styles.badges}>
          {sheetMarker.state && <Badge label={sheetMarker.state} variant="state" state={sheetMarker.state} />}
          {sheetMarker.era && <Badge label={sheetMarker.era} variant="era" />}
          {sheetMarker.category && !sheetMarker.era && <Badge label={sheetMarker.category} variant="era" />}
        </View>

        <Text style={[styles.name, { color: c.ink }]} numberOfLines={2}>
          {sheetMarker.name}
        </Text>

        <DistancePill meters={sheetMarker.distance_m} tone="gold" />

        <Text style={[styles.desc, { color: c.ink2 }]} numberOfLines={4}>
          {excerpt(sheetMarker.description)}
        </Text>

        <View style={styles.actions}>
          <Button
            label={speaking ? 'Stop' : 'Listen'}
            variant={speaking ? 'secondary' : 'primary'}
            onPress={() => onToggleListen(sheetMarker)}
            style={styles.flex}
          />
          <Button
            label="Full Detail"
            variant="secondary"
            onPress={() => onFullDetail(sheetMarker)}
            style={styles.flex}
          />
        </View>
        <View style={styles.actions}>
          <Button
            label="Navigate"
            variant="secondary"
            onPress={() => onNavigate(sheetMarker)}
            style={styles.flex}
          />
          <Button
            label={saved ? 'Saved' : 'Save'}
            variant="ghost"
            onPress={() => onToggleSave(sheetMarker)}
            style={styles.flex}
          />
        </View>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    borderTopWidth: 1.5,
    paddingHorizontal: SPACE.xl,
    paddingTop: SPACE.md,
    gap: SPACE.md,
  },
  grabberHit: { alignSelf: 'center', paddingVertical: SPACE.sm, paddingHorizontal: SPACE.xxl },
  grabber: { width: 38, height: 3.5, borderRadius: 2, opacity: 0.5 },
  badges: { flexDirection: 'row', gap: SPACE.sm, flexWrap: 'wrap' },
  name: { fontFamily: FONTS.displayMedium, fontSize: TYPE.markerNameSm, lineHeight: 28 },
  desc: { fontFamily: FONTS.body, fontSize: TYPE.bodySm, lineHeight: 20 },
  actions: { flexDirection: 'row', gap: SPACE.sm, alignItems: 'center', marginTop: SPACE.xs },
  flex: { flex: 1 },
  pipHolder: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 30 },
});
