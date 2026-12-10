import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FONTS, RADIUS, SMALL_CAPS, SPACE, TYPE } from '@/constants/design';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DistancePill } from '@/components/ui/DistancePill';
import { SignGraphic } from '@/components/ui/SignGraphic';
import { TtsWave } from '@/components/ui/TtsWave';
import { useColors } from '@/hooks/useTheme';
import { useAlertSettings } from '@/hooks/useAlertSettings';
import {
  getMarkerById,
  haversineMeters,
  isSaved,
  toggleSaved,
  type Marker,
} from '@/services/database';
import { getCurrentPosition } from '@/services/location';
import { moreInfoUrl, navigateWithChoice, openSourceUrl } from '@/services/navigation';
import * as tts from '@/services/tts';

/** Screen 5 — the full marker record. */
export default function MarkerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { ttsEnabled } = useAlertSettings();

  const [marker, setMarker] = useState<Marker | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [saved, setSaved] = useState(false);
  const [distance, setDistance] = useState<number | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const decoded = decodeURIComponent(String(id ?? ''));
      const row = await getMarkerById(decoded);
      if (cancelled) return;
      if (!row) {
        setNotFound(true);
        return;
      }
      setMarker(row);
      setSaved(await isSaved(row.id));

      const pos = await getCurrentPosition();
      if (pos && !cancelled) {
        setDistance(
          haversineMeters(pos.coords.latitude, pos.coords.longitude, row.lat, row.lon),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => tts.subscribe((s) => setSpeaking(s.currentKey === marker?.id)), [marker?.id]);

  // Leaving the screen shouldn't leave a voice reading into an empty room.
  useEffect(() => () => tts.stopAll(), []);

  const readAloud = useCallback(() => {
    if (!marker) return;
    if (speaking) {
      tts.stopAll();
      return;
    }
    tts.enqueue({ key: marker.id, text: tts.markerSpeechText(marker) });
  }, [marker, speaking]);

  const infoTarget = marker
    ? moreInfoUrl(marker)
    : { url: '', label: 'More Info', exact: true };

  const moreInfo = useCallback(async () => {
    if (!marker) return;
    await openSourceUrl(moreInfoUrl(marker).url, c.gold, c.bg);
  }, [marker, c.gold, c.bg]);

  if (notFound) {
    return (
      <View style={[styles.center, { backgroundColor: c.bg }]}>
        <Text style={[styles.missing, { color: c.ink2 }]}>That marker is no longer in the database.</Text>
        <Button label="Go back" variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }

  if (!marker) {
    return (
      <View style={[styles.center, { backgroundColor: c.bg }]}>
        <ActivityIndicator color={c.gold} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + SPACE.md, paddingBottom: insets.bottom + 120 },
        ]}
      >
        <View style={styles.topRow}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
            <Text style={[styles.back, { color: c.gold }]}>‹ Back</Text>
          </Pressable>

          <Pressable
            onPress={readAloud}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={speaking ? 'Stop reading' : 'Read this marker aloud'}
            style={[styles.listen, { borderColor: c.borderG, backgroundColor: c.goldDim }]}
          >
            <TtsWave active={speaking} height={12} barWidth={2} gap={2} />
            <Text style={[styles.listenLabel, { color: c.gold }]}>
              {speaking ? 'Stop' : ttsEnabled ? 'Listen' : 'Listen'}
            </Text>
          </Pressable>
        </View>

        {/* A real photo when we have one; otherwise the rendered sign, which is
            always better than an empty frame or a broken image icon. */}
        {marker.image_url && !photoFailed ? (
          <View style={[styles.photoFrame, { borderColor: c.borderG, backgroundColor: c.surf }]}>
            <Image
              source={{ uri: marker.image_url }}
              style={styles.photo}
              resizeMode="cover"
              onError={() => setPhotoFailed(true)}
              accessibilityLabel={`Photograph of ${marker.name}`}
            />
          </View>
        ) : (
          <SignGraphic
            name={marker.name}
            inscription={marker.description}
            state={marker.state}
            erectedBy={marker.erected_by}
            erectedYear={marker.erected_year}
          />
        )}

        {marker.image_url && !photoFailed && marker.image_credit && (
          <Text style={[styles.credit, { color: c.ink3, borderTopColor: c.border }]}>
            Photo: {marker.image_credit}
          </Text>
        )}

        <Text style={[styles.coords, { color: c.ink3 }]} selectable>
          {marker.lat.toFixed(5)}, {marker.lon.toFixed(5)}
        </Text>

        <View style={styles.badges}>
          {marker.state && <Badge label={marker.state} variant="state" state={marker.state} />}
          {marker.era && <Badge label={marker.era} variant="era" />}
          {marker.category && <Badge label={marker.category} variant="neutral" />}
          {distance !== null && <DistancePill meters={distance} />}
        </View>

        <Text style={[styles.name, { color: c.ink }]}>{marker.name}</Text>

        <Text style={[styles.body, { color: c.ink2 }]}>
          {marker.description ??
            'This marker’s location is recorded but its inscription isn’t. “More Info” opens the best source page we have — HMDB, OpenStreetMap, or the state database — which usually has the full text.'}
        </Text>

        {/* Every line of inscription text names its source. Nothing in this app
            is generated, and after v1 that needs to be visible, not asserted. */}
        {marker.description && (
          <Text style={[styles.provenance, { color: c.ink3, borderTopColor: c.border }]}>
            Inscription transcribed from {SOURCE_LABELS[marker.inscription_source ?? 'osm']}
            {marker.name_synthesized ? ' · title derived from the inscription' : ''}
          </Text>
        )}

        {(marker.erected_year || marker.erected_by) && (
          <Text style={[styles.attribution, { color: c.ink3 }]}>
            Erected{marker.erected_year ? ` ${marker.erected_year}` : ''}
            {marker.erected_by ? ` by ${marker.erected_by}` : ''}
          </Text>
        )}
      </ScrollView>

      <View
        style={[
          styles.footer,
          {
            backgroundColor: c.surf,
            borderTopColor: c.borderG,
            paddingBottom: insets.bottom + SPACE.md,
          },
        ]}
      >
        <View style={styles.footerRow}>
          <Button
            label="Directions"
            variant="primary"
            onPress={() => navigateWithChoice(marker.lat, marker.lon, marker.name)}
            style={styles.flex}
          />
          <Button label={infoTarget.label} variant="secondary" onPress={() => void moreInfo()} style={styles.flex} />
          <Button
            label={saved ? 'Saved' : 'Save'}
            variant="ghost"
            compact
            onPress={async () => setSaved(await toggleSaved(marker.id))}
          />
        </View>
        <Text style={[styles.footerNote, { color: c.ink3 }]}>
          {infoTarget.exact
            ? 'Opens within Waymark · Open in browser ↗'
            : 'No exact HMDB link known — opens an HMDB search'}
        </Text>
      </View>
    </View>
  );
}

const SOURCE_LABELS: Record<string, string> = {
  osm: 'OpenStreetMap',
  hmdb: 'the Historical Marker Database',
  wikidata: 'Wikidata',
  state: 'the state marker database',
};

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: SPACE.lg, padding: SPACE.xl },
  missing: { fontFamily: FONTS.body, fontSize: TYPE.body, textAlign: 'center' },
  content: { paddingHorizontal: SPACE.xl, gap: SPACE.md },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: SPACE.sm },
  back: { fontFamily: FONTS.bodyMedium, fontSize: TYPE.body },
  listen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    paddingHorizontal: SPACE.md,
    paddingVertical: SPACE.sm,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  listenLabel: { ...SMALL_CAPS },
  photoFrame: { borderRadius: RADIUS.md, borderWidth: 1, overflow: 'hidden' },
  photo: { width: '100%', aspectRatio: 4 / 3 },
  credit: {
    fontFamily: FONTS.body,
    fontSize: TYPE.smallCaps,
    textAlign: 'center',
    paddingTop: SPACE.sm,
  },
  provenance: {
    fontFamily: FONTS.body,
    fontSize: TYPE.smallCaps + 1,
    lineHeight: 16,
    borderTopWidth: 1,
    paddingTop: SPACE.md,
    marginTop: SPACE.sm,
  },
  coords: { fontFamily: FONTS.mono, fontSize: TYPE.coords, textAlign: 'center', letterSpacing: 0.5 },
  badges: { flexDirection: 'row', gap: SPACE.sm, flexWrap: 'wrap', alignItems: 'center', marginTop: SPACE.sm },
  name: { fontFamily: FONTS.displayMedium, fontSize: TYPE.markerNameLg, lineHeight: 33 },
  body: { fontFamily: FONTS.body, fontSize: TYPE.body, lineHeight: 23 },
  attribution: { fontFamily: FONTS.displayItalic, fontSize: TYPE.body, marginTop: SPACE.sm },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 1,
    paddingHorizontal: SPACE.xl,
    paddingTop: SPACE.md,
    gap: SPACE.sm,
  },
  footerRow: { flexDirection: 'row', gap: SPACE.sm, alignItems: 'center' },
  flex: { flex: 1 },
  footerNote: { fontFamily: FONTS.body, fontSize: TYPE.smallCaps, textAlign: 'center', letterSpacing: 0.2 },
});
