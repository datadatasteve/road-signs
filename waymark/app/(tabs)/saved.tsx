import React, { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FONTS, RADIUS, SMALL_CAPS, SPACE, TYPE } from '@/constants/design';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { MarkerPin } from '@/components/map/MarkerPin';
import { WaymarkMap, type WaymarkMapHandle } from '@/components/map/MapView';
import { PinSheet } from '@/components/map/PinSheet';
import { Segmented } from '@/components/ui/Segmented';
import { useColors } from '@/hooks/useTheme';
import {
  getSavedMarkers,
  haversineMeters,
  toggleSaved,
  type Marker,
  type MarkerWithDistance,
} from '@/services/database';
import { getCurrentPosition } from '@/services/location';
import * as tts from '@/services/tts';
import { navigateWithChoice } from '@/services/navigation';

export default function SavedScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<Array<Marker & { saved_at: number }>>([]);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<'list' | 'map'>('list');
  const [selected, setSelected] = useState<MarkerWithDistance | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const mapRef = useRef<WaymarkMapHandle>(null);

  // The Saved map is scoped to saved markers only — the main Map tab stays
  // unfiltered, as the feedback asks.
  const savedOnly = useMemo(() => items as Marker[], [items]);

  const region = useMemo(() => {
    if (items.length === 0) return undefined;
    const lats = items.map((m) => m.lat);
    const lons = items.map((m) => m.lon);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLon = Math.min(...lons), maxLon = Math.max(...lons);
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLon + maxLon) / 2,
      // Pad so pins never sit against the edge, with a floor for a single pin.
      latitudeDelta: Math.max((maxLat - minLat) * 1.4, 0.05),
      longitudeDelta: Math.max((maxLon - minLon) * 1.4, 0.05),
    };
  }, [items]);

  // Reload on focus — markers get saved from four other screens.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void (async () => {
        const rows = await getSavedMarkers();
        if (!cancelled) {
          setItems(rows);
          setLoaded(true);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, []),
  );

  React.useEffect(() => tts.subscribe((st) => setSpeakingId(st.currentKey)), []);

  const selectOnMap = useCallback(async (m: Marker) => {
    const pos = await getCurrentPosition();
    const distance = pos
      ? haversineMeters(pos.coords.latitude, pos.coords.longitude, m.lat, m.lon)
      : Number.NaN;
    setSelected({ ...m, distance_m: distance });
  }, []);

  const unsave = useCallback(async (id: string) => {
    await toggleSaved(id);
    setItems((prev) => prev.filter((m) => m.id !== id));
  }, []);

  return (
    <View style={[styles.screen, { backgroundColor: c.bg, paddingTop: insets.top + SPACE.lg }]}>
      <View style={styles.header}>
        <Text style={[styles.eyebrow, { color: c.gold }]}>Saved</Text>
        <Text style={[styles.title, { color: c.ink }]}>
          {items.length} marker{items.length === 1 ? '' : 's'}
        </Text>
        {items.length > 0 && (
          <View style={styles.viewToggle}>
            <Segmented
              options={[
                { id: 'list', label: 'List' },
                { id: 'map', label: 'Map' },
              ]}
              value={view}
              onChange={(v) => setView(v as 'list' | 'map')}
            />
          </View>
        )}
      </View>

      {view === 'map' && items.length > 0 && (
        <View style={styles.mapWrap}>
          <WaymarkMap
            ref={mapRef}
            markers={savedOnly}
            initialRegion={region}
            selectedId={selected?.id ?? null}
            onSelectMarker={(m) => void selectOnMap(m)}
            onPressMap={() => setSelected(null)}
          />
          <PinSheet
            marker={selected}
            saved
            speaking={speakingId === selected?.id}
            onClose={() => setSelected(null)}
            onFullDetail={(m) => router.push(`/marker/${encodeURIComponent(m.id)}`)}
            onNavigate={(m) => navigateWithChoice(m.lat, m.lon, m.name)}
            onToggleSave={(m) => void unsave(m.id)}
            onToggleListen={(m) => {
              if (speakingId === m.id) tts.stopAll();
              else {
                tts.stopAll();
                tts.enqueue({ key: m.id, text: tts.markerSpeechText(m) });
              }
            }}
          />
        </View>
      )}

      {view === 'list' && (
      <FlatList
        data={items}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          loaded ? (
            <View style={styles.empty}>
              <Text style={[styles.emptyTitle, { color: c.ink2 }]}>Nothing saved yet</Text>
              <Text style={[styles.emptyBody, { color: c.ink3 }]}>
                Tap Save on any marker — from the map, a search result, or an alert while you’re
                driving — and it lands here for later.
              </Text>
              <Button
                label="Browse the map"
                variant="secondary"
                onPress={() => router.push('/(tabs)')}
              />
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <View style={[styles.card, { backgroundColor: c.surf, borderColor: c.border }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={item.name}
              onPress={() => router.push(`/marker/${encodeURIComponent(item.id)}`)}
              style={styles.cardMain}
            >
              <View style={styles.cardPin}>
                <MarkerPin state={item.state} />
              </View>
              <View style={styles.cardBody}>
                <Text style={[styles.cardName, { color: c.ink }]} numberOfLines={2}>
                  {item.name}
                </Text>
                <View style={styles.cardMeta}>
                  {item.state && <Badge label={item.state} variant="state" state={item.state} />}
                  {item.era && <Badge label={item.era} variant="era" />}
                </View>
              </View>
            </Pressable>

            <View style={styles.cardActions}>
              <Button
                label="Directions"
                variant="ghost"
                compact
                onPress={() => navigateWithChoice(item.lat, item.lon, item.name)}
              />
              <Button
                label="Remove"
                variant="ghost"
                compact
                onPress={() => void unsave(item.id)}
              />
            </View>
          </View>
        )}
      />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: SPACE.xl, gap: SPACE.xs, paddingBottom: SPACE.md },
  viewToggle: { marginTop: SPACE.sm },
  mapWrap: { flex: 1 },
  eyebrow: SMALL_CAPS,
  title: { fontFamily: FONTS.displayMedium, fontSize: TYPE.markerNameLg },
  list: { padding: SPACE.lg, gap: SPACE.sm, paddingBottom: SPACE.xxl },
  card: { borderRadius: RADIUS.md, borderWidth: 1, overflow: 'hidden' },
  cardMain: { flexDirection: 'row', alignItems: 'center', gap: SPACE.lg, padding: SPACE.lg },
  cardPin: { width: 24, alignItems: 'center' },
  cardBody: { flex: 1, gap: SPACE.sm },
  cardName: { fontFamily: FONTS.displayMedium, fontSize: 18, lineHeight: 23 },
  cardMeta: { flexDirection: 'row', gap: SPACE.sm, flexWrap: 'wrap' },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACE.sm,
    paddingHorizontal: SPACE.md,
    paddingBottom: SPACE.md,
  },
  empty: { alignItems: 'center', gap: SPACE.md, paddingVertical: SPACE.xxl, paddingHorizontal: SPACE.lg },
  emptyTitle: { fontFamily: FONTS.displayMedium, fontSize: 20 },
  emptyBody: {
    fontFamily: FONTS.body,
    fontSize: TYPE.bodySm,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: SPACE.sm,
  },
});
