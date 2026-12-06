import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FONTS, RADIUS, SMALL_CAPS, SPACE, TYPE } from '@/constants/design';
import { Button } from '@/components/ui/Button';
import { useColors } from '@/hooks/useTheme';
import { setSetting } from '@/services/database';
import {
  IS_EXPO_GO,
  getPermissionState,
  requestBackgroundPermission,
  requestForegroundPermission,
  startBackgroundLocation,
} from '@/services/location';
import { requestNotificationPermission } from '@/services/notifications';

type Step = 'foreground' | 'background' | 'done';

/**
 * The permission ladder, one rung at a time.
 *
 * Android 10+ refuses to show the background-location dialog unless foreground
 * is already granted, and a wall of three system prompts at once gets denied
 * out of reflex — so each is asked separately, after the benefit is stated.
 */
export default function OnboardingScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<Step>('foreground');
  const [busy, setBusy] = useState(false);
  const [foregroundDenied, setForegroundDenied] = useState(false);

  useEffect(() => {
    void (async () => {
      const state = await getPermissionState();
      if (state.foreground && (state.background || !state.backgroundSupported)) {
        finish();
      } else if (state.foreground) {
        setStep('background');
      }
    })();
  }, []);

  const finish = useCallback(() => {
    void setSetting('onboarding_complete', 'true');
    router.replace('/(tabs)');
  }, []);

  const askForeground = useCallback(async () => {
    setBusy(true);
    const granted = await requestForegroundPermission();
    setBusy(false);
    if (granted) setStep('background');
    else setForegroundDenied(true);
  }, []);

  const askBackground = useCallback(async () => {
    setBusy(true);
    // Notifications are requested alongside, since they're the delivery
    // mechanism for the thing background location makes possible.
    await requestNotificationPermission();
    const granted = await requestBackgroundPermission();
    if (granted) await startBackgroundLocation();
    else await setSetting('background_alerts_enabled', 'false');
    setBusy(false);
    finish();
  }, [finish]);

  return (
    <View style={[styles.screen, { backgroundColor: c.bg, paddingTop: insets.top + SPACE.xxl }]}>
      <ScrollView contentContainerStyle={styles.content}>
        {step === 'foreground' ? (
          <>
            <Text style={[styles.eyebrow, { color: c.gold }]}>Step 1 of 2</Text>
            <Text style={[styles.title, { color: c.ink }]}>Find markers around you</Text>
            <Text style={[styles.body, { color: c.ink2 }]}>
              Waymark needs your location to know which historical markers are nearby and how far
              ahead they are. Your location stays on this phone — nothing is uploaded anywhere.
            </Text>

            {foregroundDenied && (
              <Text style={[styles.warning, { color: c.ink2, borderColor: c.borderG, backgroundColor: c.surf }]}>
                Without location, Waymark can still browse and search the map, but it can’t tell you
                what’s coming up. You can grant it later in your phone’s app settings.
              </Text>
            )}
          </>
        ) : (
          <>
            <Text style={[styles.eyebrow, { color: c.gold }]}>Step 2 of 2</Text>
            <Text style={[styles.title, { color: c.ink }]}>Get alerted even when your screen is off</Text>
            <Text style={[styles.body, { color: c.ink2 }]}>
              On a drive your phone is usually locked in a mount or in your pocket. With background
              location, Waymark keeps watching for markers and sends a notification when one is
              coming up — so you hear about it before you pass it.
            </Text>
            <Text style={[styles.body, { color: c.ink2 }]}>
              Android will ask you to choose “Allow all the time” on the next screen.
            </Text>

            {IS_EXPO_GO && (
              <Text style={[styles.warning, { color: c.ink2, borderColor: c.borderG, backgroundColor: c.surf }]}>
                You’re running inside Expo Go, which can’t do background location. Everything else
                works — alerts will fire whenever Waymark is open on screen. Install the built APK
                to get screen-off alerts.
              </Text>
            )}
          </>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + SPACE.xl }]}>
        {step === 'foreground' ? (
          <>
            <Button
              label={foregroundDenied ? 'Try Again' : 'Allow Location'}
              variant="primary"
              loading={busy}
              onPress={() => void askForeground()}
            />
            <Button label="Not now" variant="ghost" onPress={finish} />
          </>
        ) : (
          <>
            <Button
              label={IS_EXPO_GO ? 'Continue' : 'Allow in Background'}
              variant="primary"
              loading={busy}
              onPress={() => (IS_EXPO_GO ? finish() : void askBackground())}
            />
            <Button label="Only while the app is open" variant="ghost" onPress={finish} />
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: SPACE.xl, gap: SPACE.md, paddingBottom: SPACE.xl },
  eyebrow: SMALL_CAPS,
  title: { fontFamily: FONTS.displayMedium, fontSize: TYPE.markerNameLg, lineHeight: 33 },
  body: { fontFamily: FONTS.body, fontSize: TYPE.body, lineHeight: 22 },
  warning: {
    fontFamily: FONTS.body,
    fontSize: TYPE.bodySm,
    lineHeight: 20,
    padding: SPACE.lg,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    marginTop: SPACE.sm,
  },
  footer: { paddingHorizontal: SPACE.xl, gap: SPACE.sm },
});
