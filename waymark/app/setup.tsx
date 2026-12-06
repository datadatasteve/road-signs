import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FONTS, RADIUS, SMALL_CAPS, SPACE, TYPE } from '@/constants/design';
import { Button } from '@/components/ui/Button';
import { useColors } from '@/hooks/useTheme';
import { importAllMarkers, needsInitialImport, type SyncProgress } from '@/services/dataSync';

/**
 * First-launch data download.
 *
 * Runs once, over a network the user is presumably on at home, and everything
 * afterwards is offline. It is deliberately interruptible: a failed region is
 * skipped rather than restarting the whole national import, and the user can
 * continue into the app as soon as anything has landed.
 */
export default function SetupScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  // Settings → "Download / update data" pushes /setup?refresh=1. Without the
  // flag this screen is first-launch only and bounces a non-empty database
  // straight back into the app (setup → onboarding → tabs/map).
  const { refresh } = useLocalSearchParams<{ refresh?: string }>();
  const isRefresh = refresh === '1';

  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const startedRef = useRef(false);

  const start = useCallback(async () => {
    setError(null);
    setDone(false);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const final = await importAllMarkers(setProgress, controller.signal);
      if (final.markersImported === 0) {
        setError(
          'No markers could be downloaded. Check your internet connection and try again — OpenStreetMap’s servers also refuse requests when they are busy.',
        );
      } else {
        setDone(true);
      }
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err));
    } finally {
      abortRef.current = null;
    }
  }, []);

  useEffect(() => {
    // Guard against React 18 double-invoking effects in development.
    if (startedRef.current) return;
    startedRef.current = true;
    void (async () => {
      if (!isRefresh && !(await needsInitialImport())) {
        router.replace('/onboarding');
        return;
      }
      await start();
    })();
    return () => abortRef.current?.abort();
  }, [start, isRefresh]);

  const pct = Math.round((progress?.fraction ?? 0) * 100);
  const running = !!progress && !done && !error && progress.phase !== 'done';
  // First launch continues into onboarding; a refresh returns where it came from.
  const leave = () => (isRefresh ? router.back() : router.replace('/onboarding'));

  return (
    <View style={[styles.screen, { backgroundColor: c.bg, paddingTop: insets.top + SPACE.xxl }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.eyebrow, { color: c.gold }]}>
          {isRefresh ? 'Marker data' : 'First Launch'}
        </Text>
        <Text style={[styles.title, { color: c.ink }]}>
          {isRefresh ? 'Updating marker data' : 'Downloading marker data'}
        </Text>
        <Text style={[styles.sub, { color: c.ink2 }]}>
          Waymark is pulling every US historical marker from OpenStreetMap into a database on this
          phone. It only happens once — after this, the app works with no signal at all.
        </Text>

        <View style={[styles.card, { backgroundColor: c.surf, borderColor: c.border }]}>
          <View style={[styles.track, { backgroundColor: c.bg2 }]}>
            <View
              style={[
                styles.fill,
                { backgroundColor: c.gold, width: `${Math.max(pct, 2)}%` },
              ]}
            />
          </View>

          <View style={styles.statusRow}>
            {running && <ActivityIndicator size="small" color={c.gold} />}
            <Text style={[styles.status, { color: c.ink2 }]} numberOfLines={2}>
              {error ? 'Download failed' : (progress?.message ?? 'Starting…')}
            </Text>
          </View>

          <View style={[styles.stats, { borderTopColor: c.border }]}>
            <Stat label="Regions" value={`${progress?.tilesDone ?? 0} / ${progress?.tilesTotal ?? 16}`} />
            <Stat label="Markers" value={(progress?.markersImported ?? 0).toLocaleString()} />
            <Stat label="Merged" value={(progress?.duplicatesMerged ?? 0).toLocaleString()} />
          </View>
        </View>

        {error && (
          <Text style={[styles.error, { color: c.ink2, backgroundColor: c.surf, borderColor: c.borderG }]}>
            {error}
          </Text>
        )}

        {!!progress?.failedTiles.length && !error && (
          <Text style={[styles.note, { color: c.ink3 }]}>
            Skipped for now: {progress.failedTiles.join(', ')}. Waymark retries these on its weekly
            refresh.
          </Text>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + SPACE.xl }]}>
        {done ? (
          <Button label="Continue" variant="primary" onPress={leave} />
        ) : error ? (
          <>
            <Button label="Try Again" variant="primary" onPress={() => void start()} />
            <Button label="Skip for now" variant="ghost" onPress={leave} />
          </>
        ) : (
          <Button
            label={`Continue with ${(progress?.markersImported ?? 0).toLocaleString()} markers`}
            variant="ghost"
            disabled={(progress?.markersImported ?? 0) === 0}
            onPress={() => {
              abortRef.current?.abort();
              leave();
            }}
          />
        )}
      </View>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color: c.ink }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: c.ink3 }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: SPACE.xl, gap: SPACE.md, paddingBottom: SPACE.xl },
  eyebrow: SMALL_CAPS,
  title: { fontFamily: FONTS.displayMedium, fontSize: TYPE.markerNameLg, lineHeight: 32 },
  sub: { fontFamily: FONTS.body, fontSize: TYPE.bodySm, lineHeight: 21 },
  card: {
    marginTop: SPACE.lg,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: SPACE.lg,
    gap: SPACE.md,
  },
  track: { height: 5, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, minHeight: 22 },
  status: { fontFamily: FONTS.body, fontSize: TYPE.bodySm, flex: 1 },
  stats: { flexDirection: 'row', borderTopWidth: 1, paddingTop: SPACE.md, gap: SPACE.lg },
  stat: { flex: 1, gap: 2 },
  statValue: { fontFamily: FONTS.bodyMedium, fontSize: TYPE.body },
  statLabel: { ...SMALL_CAPS },
  error: {
    fontFamily: FONTS.body,
    fontSize: TYPE.bodySm,
    lineHeight: 20,
    padding: SPACE.lg,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  note: { fontFamily: FONTS.body, fontSize: TYPE.smallCaps + 1, lineHeight: 16 },
  footer: { paddingHorizontal: SPACE.xl, gap: SPACE.sm },
});
