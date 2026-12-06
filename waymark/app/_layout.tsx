import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
// Imported by exact file path rather than from each package's index. Importing
// the index pulls every weight the package ships into the bundle — about 4 MB
// of fonts the app never renders.
import CormorantGaramond_400Regular from '@expo-google-fonts/cormorant-garamond/400Regular/CormorantGaramond_400Regular.ttf';
import CormorantGaramond_400Regular_Italic from '@expo-google-fonts/cormorant-garamond/400Regular_Italic/CormorantGaramond_400Regular_Italic.ttf';
import CormorantGaramond_500Medium from '@expo-google-fonts/cormorant-garamond/500Medium/CormorantGaramond_500Medium.ttf';
import CormorantGaramond_600SemiBold from '@expo-google-fonts/cormorant-garamond/600SemiBold/CormorantGaramond_600SemiBold.ttf';
import DMSans_300Light from '@expo-google-fonts/dm-sans/300Light/DMSans_300Light.ttf';
import DMSans_400Regular from '@expo-google-fonts/dm-sans/400Regular/DMSans_400Regular.ttf';
import DMSans_500Medium from '@expo-google-fonts/dm-sans/500Medium/DMSans_500Medium.ttf';
import DMSans_600SemiBold from '@expo-google-fonts/dm-sans/600SemiBold/DMSans_600SemiBold.ttf';

import { DARK } from '@/constants/design';
import { ThemeProvider, useColors, useTheme } from '@/hooks/useTheme';
import { getDb } from '@/services/database';
import { addNotificationResponseListener, configureNotifications } from '@/services/notifications';
import { navigateTo } from '@/services/navigation';
// Side-effect import: registers the background location task at bundle load,
// which TaskManager requires to happen before any screen mounts.
import '@/services/proximity';

void SplashScreen.preventAutoHideAsync().catch(() => {});

/**
 * Nothing at boot may block forever.
 *
 * Fonts and the database both settle in milliseconds when they work — but when
 * one of them doesn't, waiting on it with no deadline leaves the app frozen on
 * the splash screen with no error anywhere, which is indistinguishable from a
 * crash. After this long the app starts anyway: a missing font renders in the
 * system face, and a database that isn't up yet is reported on screen.
 */
const BOOT_TIMEOUT_MS = 6000;

type DbState = 'pending' | 'ready' | 'failed';

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    CormorantGaramond_400Regular,
    CormorantGaramond_400Regular_Italic,
    CormorantGaramond_500Medium,
    CormorantGaramond_600SemiBold,
    DMSans_300Light,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
  });

  const [dbState, setDbState] = useState<DbState>('pending');
  const [dbError, setDbError] = useState<string | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setDbState('pending');
    (async () => {
      try {
        await getDb();
        if (!cancelled) setDbState('ready');
      } catch (err) {
        if (cancelled) return;
        console.warn('[waymark] database init failed:', err);
        setDbError(err instanceof Error ? err.message : String(err));
        setDbState('failed');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), BOOT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  const fontsSettled = fontsLoaded || !!fontError;
  const dbSettled = dbState !== 'pending';
  const ready = (fontsSettled && dbSettled) || timedOut;

  // Hand off from the native splash as soon as React is rendering, rather than
  // waiting on a layout callback that a null render would never fire. From here
  // on the user is looking at the app's own boot screen, not a frozen image.
  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => {});
  }, []);

  // Boot progress in the terminal, so a stall names its own cause instead of
  // presenting as a frozen splash screen with nothing logged anywhere.
  useEffect(() => {
    if (fontsLoaded) console.log('[waymark] fonts loaded');
    else if (fontError) console.warn('[waymark] fonts failed:', fontError.message);
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    if (dbState === 'ready') console.log('[waymark] database ready');
  }, [dbState]);

  useEffect(() => {
    if (!timedOut) return;
    if (!fontsSettled) {
      console.warn(
        `[waymark] boot timed out after ${BOOT_TIMEOUT_MS}ms waiting on fonts — starting with system fonts. ` +
          'Usually the phone cannot fetch assets from the dev server; check both are on the same network.',
      );
    }
    if (!dbSettled) {
      console.warn(
        `[waymark] boot timed out after ${BOOT_TIMEOUT_MS}ms waiting on SQLite — starting anyway.`,
      );
    }
  }, [timedOut, fontsSettled, dbSettled]);

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        {ready ? (
          <AppShell dbFailed={dbState === 'failed'} dbError={dbError} />
        ) : (
          <BootScreen
            waitingOn={!fontsSettled && !dbSettled ? 'fonts and database' : !fontsSettled ? 'fonts' : 'database'}
          />
        )}
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

/** Shown for the fraction of a second boot normally takes — and visibly, if it doesn't. */
function BootScreen({ waitingOn }: { waitingOn: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 2500);
    return () => clearTimeout(t);
  }, []);

  return (
    <View style={[styles.boot, { backgroundColor: DARK.bg }]}>
      <Text style={[styles.bootTitle, { color: DARK.gold }]}>WAYMARK</Text>
      <ActivityIndicator color={DARK.gold} />
      {slow && (
        <Text style={[styles.bootNote, { color: DARK.ink2 }]}>
          Still starting up — waiting on {waitingOn}.
        </Text>
      )}
    </View>
  );
}

function AppShell({ dbFailed, dbError }: { dbFailed: boolean; dbError: string | null }) {
  const c = useColors();
  const { theme } = useTheme();

  // Notification action buttons: More Info opens the marker, Navigate hands off
  // to the nav app, Skip just dismisses. Both calls are no-ops where the
  // notifications module can't load (Expo Go), so nothing here can throw.
  useEffect(() => {
    void configureNotifications(false);

    return addNotificationResponseListener(({ action, markerId, lat, lon, name }) => {
      if (action === 'navigate' && lat != null && lon != null) {
        void navigateTo(lat, lon, name);
        return;
      }
      if (action === 'skip') return;
      if (markerId) router.push(`/marker/${encodeURIComponent(markerId)}`);
    });
  }, []);

  return (
    <>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      {dbFailed && <DbBanner message={dbError} />}
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: c.bg },
          animation: 'fade',
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="setup" options={{ gestureEnabled: false }} />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
        <Stack.Screen name="marker/[id]" options={{ animation: 'slide_from_right' }} />
      </Stack>
    </>
  );
}

/**
 * The database is where every marker lives, so if it failed the app is going to
 * behave strangely. Say so plainly instead of letting the user discover it as a
 * series of empty screens.
 */
function DbBanner({ message }: { message: string | null }) {
  const c = useColors();
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <Pressable
      onPress={() => setDismissed(true)}
      accessibilityRole="button"
      accessibilityLabel="Dismiss database warning"
      style={[styles.dbBanner, { backgroundColor: c.surf, borderBottomColor: c.gold }]}
    >
      <Text style={[styles.dbBannerText, { color: c.ink }]} numberOfLines={3}>
        Waymark couldn’t open its database{message ? `: ${message}` : '.'} Markers won’t load. Tap to
        dismiss, then restart the app.
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  boot: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, padding: 32 },
  bootTitle: { fontSize: 15, letterSpacing: 4, fontWeight: '600' },
  bootNote: { fontSize: 12, textAlign: 'center', lineHeight: 18 },
  dbBanner: { paddingTop: 44, paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1.5 },
  dbBannerText: { fontSize: 12, lineHeight: 17 },
});
