import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FONTS, RADIUS, SPACE, TYPE } from '@/constants/design';
import { LayerToggle, WaymarkMap, type MapLayerId, type WaymarkMapHandle } from '@/components/map/MapView';
import { PinSheet } from '@/components/map/PinSheet';
import { AlertBanner } from '@/components/driving/AlertBanner';
import { DrivingToggle } from '@/components/driving/DrivingToggle';
import { PassengerCard } from '@/components/driving/PassengerCard';
import { useColors } from '@/hooks/useTheme';
import { useAlertSettings } from '@/hooks/useAlertSettings';
import { useDrivingMode } from '@/hooks/useDrivingMode';
import { useNearbyMarkers } from '@/hooks/useNearbyMarkers';
import { useVoiceCommand } from '@/hooks/useVoiceCommand';
import {
  getMarkerCount,
  haversineMeters,
  isSaved,
  recordAlert,
  toggleSaved,
  type Marker,
  type MarkerWithDistance,
} from '@/services/database';
import { moreInfoUrl, navigateTo, openSourceUrl } from '@/services/navigation';
import * as tts from '@/services/tts';

/** Quiet window after a dismissal, so "skip" never chains into the next marker. */
const ALERT_QUIET_MS = 45_000;

/**
 * The map tab, which carries four of the spec's screens depending on state:
 *  - Screen 0 browsing (nothing selected)
 *  - Screen 1 pin selected (bottom sheet)
 *  - Screen 3 proximity alert (banner + voice)
 *  - Screen 4 navigation companion (passenger card)
 */
export default function MapScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<WaymarkMapHandle>(null);

  const [gate, setGate] = useState<'checking' | 'setup' | 'ready'>('checking');
  const [layer, setLayer] = useState<MapLayerId>('2d');
  const [selected, setSelected] = useState<MarkerWithDistance | null>(null);
  const [selectedSaved, setSelectedSaved] = useState(false);
  const [companion, setCompanion] = useState<MarkerWithDistance | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  // Markers the driver has already waved off this session. A set, not a single
  // id: v1 tracked only the last one, so dismissing marker A immediately
  // latched marker B, which auto-read, which the driver dismissed, which
  // latched marker C — the read-aloud loop with no exit.
  const dismissed = useRef<Set<string>>(new Set());
  // After any dismissal, no new alert may raise for this long. Without it,
  // "skip" in a marker-dense town is indistinguishable from that same loop.
  const quietUntil = useRef(0);

  const { ttsEnabled, voiceEnabled, notificationsEnabled } = useAlertSettings();
  const { position, approaching, nearby, radiusMeters, awaitingFix } = useNearbyMarkers(gate === 'ready');
  const driving = useDrivingMode(position);

  useEffect(() => {
    void (async () => {
      setGate((await getMarkerCount()) === 0 ? 'setup' : 'ready');
    })();
  }, []);

  useEffect(
    () =>
      tts.subscribe((s) => {
        setSpeaking(s.speaking);
        setSpeakingId(s.currentKey);
      }),
    [],
  );

  // The alert is latched into state rather than read straight off the proximity
  // query. It has to be: recording the alert (below) is exactly what makes
  // `approaching` stop returning this marker, so a derived banner would delete
  // itself on the next position update — about five seconds later at highway
  // speed, mid-sentence. Once raised, the alert stays up until the driver acts
  // on it or physically passes the marker.
  const [alertMarker, setAlertMarker] = useState<MarkerWithDistance | null>(null);

  // Alerts raise ONLY in driving mode. While browsing the map on foot or at a
  // desk, a marker coming into range does nothing at all.
  useEffect(() => {
    if (!driving.isDriving || alertMarker || selected || !notificationsEnabled) return;
    if (Date.now() < quietUntil.current) return;
    if (!approaching || dismissed.current.has(approaching.id)) return;
    setAlertMarker(approaching);
    // Marking it used here is what stops the background task firing a
    // notification for a marker the driver is already being told about.
    void recordAlert(approaching.id);
  }, [approaching, alertMarker, selected, notificationsEnabled, driving.isDriving]);

  // Leaving driving mode takes any live alert and its audio down with it.
  useEffect(() => {
    if (driving.isDriving) return;
    tts.stopAll();
    setAlertMarker(null);
  }, [driving.isDriving]);

  /**
   * Ends the current alert. Silences audio, remembers the marker so it can't
   * come straight back, and opens a quiet window so the next marker down the
   * road doesn't immediately take its place.
   */
  const dismissAlert = useCallback((id: string) => {
    tts.stopAll();
    dismissed.current.add(id);
    quietUntil.current = Date.now() + ALERT_QUIET_MS;
    setAlertMarker(null);
  }, []);

  // Keep the banner's distance honest as the driver closes on the marker, and
  // retire the alert once it's well behind them.
  useEffect(() => {
    if (!alertMarker || !position) return;
    const d = haversineMeters(
      position.coords.latitude,
      position.coords.longitude,
      alertMarker.lat,
      alertMarker.lon,
    );
    if (d > radiusMeters * 1.4) {
      setAlertMarker(null);
      return;
    }
    if (Math.abs(d - alertMarker.distance_m) > 40) {
      setAlertMarker({ ...alertMarker, distance_m: d });
    }
  }, [position, alertMarker, radiusMeters]);

  const openDetail = useCallback((m: Marker) => {
    router.push(`/marker/${encodeURIComponent(m.id)}`);
  }, []);

  const startNavigation = useCallback(
    async (m: MarkerWithDistance) => {
      await navigateTo(m.lat, m.lon, m.name);
      setCompanion(m);
      dismissed.current.add(m.id);
      setAlertMarker(null);
    },
    [],
  );

  const openMoreInfo = useCallback(
    async (m: Marker) => {
      await openSourceUrl(moreInfoUrl(m).url, c.gold, c.bg);
    },
    [c.gold, c.bg],
  );

  const voice = useVoiceCommand({
    marker: alertMarker,
    ttsEnabled,
    voiceEnabled,
    onCommand: (command) => {
      if (!alertMarker) return;
      switch (command) {
        case 'more_info':
          openDetail(alertMarker);
          dismissAlert(alertMarker.id);
          break;
        case 'navigate':
          void startNavigation(alertMarker);
          break;
        case 'skip':
          tts.stopAll();
          dismissAlert(alertMarker.id);
          break;
        case 'pause':
          tts.stopAll();
          break;
        case 'save':
          void toggleSaved(alertMarker.id);
          break;
      }
    },
  });

  // Companion mode ends once the marker is behind you.
  useEffect(() => {
    if (!companion || !position) return;
    const d = haversineMeters(
      position.coords.latitude,
      position.coords.longitude,
      companion.lat,
      companion.lon,
    );
    if (d < 60) setCompanion(null);
  }, [companion, position]);

  useFocusEffect(
    useCallback(() => {
      return () => tts.stopAll();
    }, []),
  );

  /** The only path by which browsing the map produces audio. */
  const toggleListen = useCallback((m: Marker) => {
    if (speakingId === m.id) {
      tts.stopAll();
      return;
    }
    tts.stopAll();
    tts.enqueue({ key: m.id, text: tts.markerSpeechText(m) });
  }, [speakingId]);

  const selectMarker = useCallback(async (m: Marker) => {
    const distance = position
      ? haversineMeters(position.coords.latitude, position.coords.longitude, m.lat, m.lon)
      : Number.NaN;
    setSelected({ ...m, distance_m: distance });
    setSelectedSaved(await isSaved(m.id));
    mapRef.current?.animateTo(m.lat, m.lon);
  }, [position]);

  if (gate === 'checking') return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  if (gate === 'setup') return <Redirect href="/setup" />;

  const userPosition = position
    ? {
        lat: position.coords.latitude,
        lon: position.coords.longitude,
        heading: position.coords.heading ?? null,
      }
    : null;

  return (
    <View style={[styles.screen, { backgroundColor: c.bg2 }]}>
      <WaymarkMap
        ref={mapRef}
        layer={layer}
        selectedId={alertMarker?.id ?? selected?.id ?? null}
        onSelectMarker={(m) => void selectMarker(m)}
        onPressMap={() => setSelected(null)}
        userPosition={userPosition}
        followUser
        routeTo={alertMarker ? { lat: alertMarker.lat, lon: alertMarker.lon } : null}
      />

      {/* Top overlay: search entry + layer toggle */}
      <View style={[styles.topBar, { top: insets.top + SPACE.md }]}>
        <Pressable
          accessibilityRole="search"
          accessibilityLabel="Search markers"
          onPress={() => router.push('/(tabs)/explore')}
          style={({ pressed }) => [
            styles.search,
            { backgroundColor: c.surf, borderColor: c.border, opacity: pressed ? 0.75 : 0.96 },
          ]}
        >
          <Text style={[styles.searchText, { color: c.ink3 }]} numberOfLines={1}>
            {nearby.length > 0
              ? `${nearby.length} marker${nearby.length === 1 ? '' : 's'} nearby`
              : awaitingFix
                ? 'Finding your location…'
                : 'Search historical markers'}
          </Text>
        </Pressable>
        <LayerToggle layer={layer} onChange={setLayer} />
      </View>

      <View style={[styles.drivingHolder, { top: insets.top + SPACE.md + 52 }]}>
        <DrivingToggle mode={driving} />
      </View>

      {/* Screen 4 — navigation companion takes precedence over everything */}
      {companion ? (
        <PassengerCard
          marker={
            userPosition
              ? {
                  ...companion,
                  distance_m: haversineMeters(
                    userPosition.lat, userPosition.lon, companion.lat, companion.lon,
                  ),
                }
              : companion
          }
          speaking={speaking}
          onOpenDetail={() => openDetail(companion)}
          onEnd={() => {
            tts.stopAll();
            setCompanion(null);
          }}
        />
      ) : alertMarker ? (
        /* Screen 3 — proximity alert */
        <AlertBanner
          marker={alertMarker}
          phase={voice.phase}
          transcript={voice.transcript}
          showFallback={voice.showFallback}
          unavailableReason={voice.unavailableReason}
          onMoreInfo={() => {
            voice.end();
            openDetail(alertMarker);
            dismissAlert(alertMarker.id);
          }}
          onNavigate={() => {
            voice.end();
            void startNavigation(alertMarker);
          }}
          onSkip={() => {
            voice.end();
            dismissAlert(alertMarker.id);
          }}
          onStop={() => {
            voice.end();
            dismissAlert(alertMarker.id);
          }}
        />
      ) : (
        /* Screen 1 — pin selected */
        <PinSheet
          marker={selected}
          saved={selectedSaved}
          speaking={speakingId === selected?.id}
          onClose={() => setSelected(null)}
          onFullDetail={openDetail}
          onNavigate={(m) => void startNavigation(m)}
          onToggleSave={async (m) => setSelectedSaved(await toggleSaved(m.id))}
          onToggleListen={toggleListen}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: {
    position: 'absolute',
    left: SPACE.lg,
    right: SPACE.lg,
    flexDirection: 'row',
    gap: SPACE.sm,
    alignItems: 'center',
  },
  search: {
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: SPACE.lg,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  searchText: { fontFamily: FONTS.body, fontSize: TYPE.body },
  drivingHolder: { position: 'absolute', left: SPACE.lg },
});
