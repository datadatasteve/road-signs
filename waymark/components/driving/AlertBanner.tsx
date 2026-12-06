import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FONTS, RADIUS, SMALL_CAPS, SPACE, TYPE } from '@/constants/design';
import { Button } from '@/components/ui/Button';
import { MicPip } from '@/components/ui/MicPip';
import { TtsWave } from '@/components/ui/TtsWave';
import { formatDistance } from '@/components/ui/DistancePill';
import { excerpt } from '@/components/map/PinSheet';
import { useColors } from '@/hooks/useTheme';
import type { MarkerWithDistance } from '@/services/database';
import type { VoiceSessionPhase } from '@/hooks/useVoiceCommand';

const VOICE_HINTS = ['more info', 'navigate here', 'skip', 'pause'];

export type AlertBannerProps = {
  marker: MarkerWithDistance | null;
  phase: VoiceSessionPhase;
  transcript: string;
  showFallback: boolean;
  /** Set when voice can't run, so the banner can say why instead of staying silent. */
  unavailableReason: string | null;
  onMoreInfo: () => void;
  onNavigate: () => void;
  onSkip: () => void;
  /** Halts audio and closes the alert without advancing to another marker. */
  onStop: () => void;
};

/**
 * Screen 3's driving banner. Everything here is sized for a glance at speed:
 * one line of eyebrow, the name, a short excerpt, and three large targets.
 */
export function AlertBanner({
  marker,
  phase,
  transcript,
  showFallback,
  unavailableReason,
  onMoreInfo,
  onNavigate,
  onSkip,
  onStop,
}: AlertBannerProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const slide = useRef(new Animated.Value(0)).current;
  // Retained so the banner can slide away after the alert is dismissed rather
  // than disappearing on the same frame.
  const [shown, setShown] = useState(marker);

  useEffect(() => {
    if (marker) setShown(marker);
    Animated.timing(slide, {
      toValue: marker ? 1 : 0,
      duration: marker ? 320 : 200,
      easing: marker ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !marker) setShown(null);
    });
  }, [marker, slide]);

  const banner = marker ?? shown;
  if (!banner) return null;

  // Audio and mic state belong to the live alert only — a banner on its way out
  // must not claim to still be reading.
  const speaking = !!marker && (phase === 'reading' || phase === 'prompting');
  const listening = !!marker && phase === 'listening';

  return (
    <>
      <View style={[styles.pipHolder, { top: insets.top + SPACE.md }]} pointerEvents="none">
        <MicPip
          state={listening ? 'listening' : speaking ? 'speaking' : 'idle'}
          label={listening && transcript ? `“${transcript}”` : undefined}
        />
      </View>

      <Animated.View
        style={[
          styles.banner,
          {
            backgroundColor: c.surf,
            borderTopColor: c.gold,
            paddingBottom: insets.bottom + SPACE.lg,
            transform: [
              { translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [420, 0] }) },
            ],
          },
        ]}
      >
        <View style={styles.eyebrowRow}>
          <Text style={[styles.eyebrow, { color: c.gold }]}>
            Approaching Marker · {formatDistance(banner.distance_m)}
          </Text>
          <View style={styles.eyebrowRight}>
            <TtsWave active={speaking} height={14} />
            {/* Always reachable, at any point in the read. A driver needs one
                obvious way to make the app stop talking. */}
            <Pressable
              onPress={onStop}
              accessibilityRole="button"
              accessibilityLabel="Stop and dismiss this alert"
              hitSlop={12}
              style={[styles.stop, { borderColor: c.borderG, backgroundColor: c.surf2 }]}
            >
              <Text style={[styles.stopLabel, { color: c.ink2 }]}>✕ Stop</Text>
            </Pressable>
          </View>
        </View>

        <Text style={[styles.name, { color: c.ink }]} numberOfLines={2}>
          {banner.name}
        </Text>

        <Text style={[styles.desc, { color: c.ink2 }]} numberOfLines={3}>
          {excerpt(banner.description, 2)}
        </Text>

        <View style={styles.actions}>
          <Button label="More Info" variant="secondary" onPress={onMoreInfo} style={styles.flex} />
          <Button label="Navigate Here" variant="primary" onPress={onNavigate} style={styles.flex} />
          <Button label="Skip" variant="ghost" compact onPress={onSkip} />
        </View>

        {/* Voice hint strip — shown while the mic is live, replaced by the
            reason when voice isn't usable so the strip is never a lie. */}
        {listening ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hints}
          >
            {VOICE_HINTS.map((hint) => (
              <View key={hint} style={[styles.hint, { borderColor: c.borderG, backgroundColor: c.goldDim }]}>
                <Text style={[styles.hintText, { color: c.gold }]}>“{hint}”</Text>
              </View>
            ))}
          </ScrollView>
        ) : showFallback && unavailableReason ? (
          <Text style={[styles.note, { color: c.ink3 }]} numberOfLines={2}>
            {unavailableReason}
          </Text>
        ) : null}
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  banner: {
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
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACE.md },
  eyebrowRight: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  stop: {
    paddingHorizontal: SPACE.md,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  stopLabel: { fontFamily: FONTS.bodySemiBold, fontSize: TYPE.smallCaps, letterSpacing: 0.6 },
  eyebrow: { ...SMALL_CAPS, flexShrink: 1 },
  name: { fontFamily: FONTS.displayMedium, fontSize: TYPE.markerNameSm, lineHeight: 28 },
  desc: { fontFamily: FONTS.body, fontSize: TYPE.bodySm, lineHeight: 20 },
  actions: { flexDirection: 'row', gap: SPACE.sm, alignItems: 'center' },
  flex: { flex: 1 },
  hints: { flexDirection: 'row', gap: SPACE.sm, paddingRight: SPACE.lg },
  hint: { paddingHorizontal: SPACE.md, paddingVertical: 5, borderRadius: RADIUS.pill, borderWidth: 1 },
  hintText: { fontFamily: FONTS.bodyMedium, fontSize: TYPE.smallCaps + 1 },
  note: { fontFamily: FONTS.body, fontSize: TYPE.smallCaps + 1, lineHeight: 15 },
  pipHolder: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 30 },
});
