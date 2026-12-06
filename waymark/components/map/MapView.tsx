import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline, Region, type MapPressEvent } from 'react-native-maps';

import { FONTS, RADIUS, SPACE, TYPE } from '@/constants/design';
import { DARK_MAP_STYLE, LIGHT_MAP_STYLE } from '@/constants/mapStyle';
import { getMarkersInBounds, type Marker as MarkerRecord } from '@/services/database';
import { MarkerPin } from '@/components/map/MarkerPin';
import { useColors, useTheme } from '@/hooks/useTheme';

/**
 * Map layers.
 *
 * All three are native Google map types, so nothing is fetched from a tile
 * server and the map renders as soon as the SDK is up. v1 drew all three from
 * raster tile overlays, which is why *every* layer came up blank rather than
 * just one — see constants/mapStyle.ts for the full reasoning.
 */
export const MAP_LAYERS = [
  { id: '2d', label: '2D', mapType: 'standard' as const, styled: true },
  { id: 'satellite', label: 'Satellite', mapType: 'hybrid' as const, styled: false },
  { id: 'topo', label: 'Topo', mapType: 'terrain' as const, styled: false },
] as const;

export type MapLayerId = (typeof MAP_LAYERS)[number]['id'];

/**
 * Above this many markers in view, the overflow renders as context dots rather
 * than full pins. Custom-view markers are the expensive part of react-native-maps.
 */
const MAX_FULL_PINS = 90;
const MAX_QUERY = 400;

export type WaymarkMapHandle = {
  animateTo: (lat: number, lon: number, zoomDeltaDeg?: number) => void;
  refresh: () => void;
};

export type WaymarkMapProps = {
  initialRegion?: Region;
  /**
   * When supplied, the map shows exactly these markers and never queries the
   * viewport. Used by the Saved tab, which is scoped to a fixed collection.
   */
  markers?: MarkerRecord[];
  selectedId?: string | null;
  onSelectMarker?: (marker: MarkerRecord) => void;
  onPressMap?: () => void;
  userPosition?: { lat: number; lon: number; heading?: number | null } | null;
  /** Draws the dotted gold approach line from Screen 3. */
  routeTo?: { lat: number; lon: number } | null;
  layer?: MapLayerId;
  showsUserHeading?: boolean;
  /** Snap the camera to the user the first time a fix arrives. */
  followUser?: boolean;
};

/**
 * Where the map sits before the first GPS fix arrives.
 *
 * Deliberately the whole continental US rather than a guessed home town: v1
 * opened on a fixed point in southeastern Pennsylvania and never moved, which
 * read as "the app ignores my location". A country-wide view is obviously not
 * a location claim, and `followUser` snaps to the real fix the moment it lands.
 */
const DEFAULT_REGION: Region = {
  latitude: 39.5,
  longitude: -98.35,
  latitudeDelta: 26,
  longitudeDelta: 26,
};

export const WaymarkMap = forwardRef<WaymarkMapHandle, WaymarkMapProps>(function WaymarkMap(
  {
    initialRegion,
    selectedId,
    onSelectMarker,
    onPressMap,
    userPosition,
    routeTo,
    layer = '2d',
    followUser = false,
    markers: fixedMarkers,
  },
  ref,
) {
  const c = useColors();
  const { theme } = useTheme();
  const mapRef = useRef<MapView>(null);
  const [viewportMarkers, setViewportMarkers] = useState<MarkerRecord[]>([]);
  const markers = fixedMarkers ?? viewportMarkers;
  const regionRef = useRef<Region>(initialRegion ?? DEFAULT_REGION);
  const queryToken = useRef(0);

  const source = MAP_LAYERS.find((l) => l.id === layer) ?? MAP_LAYERS[0];

  const loadForRegion = useCallback(async (region: Region) => {
    if (fixedMarkers) return;
    const token = ++queryToken.current;
    // A little padding so pins are already loaded just off-screen when panning.
    const padLat = region.latitudeDelta * 0.6;
    const padLon = region.longitudeDelta * 0.6;
    try {
      const rows = await getMarkersInBounds(
        region.latitude - padLat,
        region.longitude - padLon,
        region.latitude + padLat,
        region.longitude + padLon,
        MAX_QUERY,
      );
      // A slower earlier query must not overwrite a newer result.
      if (token !== queryToken.current) return;
      setViewportMarkers(rows);
    } catch {
      /* keep whatever is already on screen */
    }
  }, [fixedMarkers]);

  const onRegionChangeComplete = useCallback(
    (region: Region) => {
      regionRef.current = region;
      void loadForRegion(region);
    },
    [loadForRegion],
  );

  // The first GPS fix moves the camera; after that the user is in charge of
  // where the map is looking, so this deliberately never fires again.
  const hasCenteredOnUser = useRef(false);
  useEffect(() => {
    if (!followUser || hasCenteredOnUser.current || !userPosition) return;
    hasCenteredOnUser.current = true;
    mapRef.current?.animateToRegion(
      {
        latitude: userPosition.lat,
        longitude: userPosition.lon,
        latitudeDelta: 0.08,
        longitudeDelta: 0.08,
      },
      900,
    );
  }, [followUser, userPosition]);

  useImperativeHandle(
    ref,
    () => ({
      animateTo: (lat, lon, zoomDeltaDeg = 0.02) => {
        mapRef.current?.animateToRegion(
          {
            latitude: lat,
            longitude: lon,
            latitudeDelta: zoomDeltaDeg,
            longitudeDelta: zoomDeltaDeg,
          },
          600,
        );
      },
      refresh: () => void loadForRegion(regionRef.current),
    }),
    [loadForRegion],
  );

  // Nearest-to-center markers get full pins; the rest become context dots.
  const { pins, dots } = useMemo(() => {
    if (markers.length <= MAX_FULL_PINS) return { pins: markers, dots: [] as MarkerRecord[] };
    const { latitude, longitude } = regionRef.current;
    const ranked = [...markers].sort((a, b) => {
      const da = (a.lat - latitude) ** 2 + (a.lon - longitude) ** 2;
      const db = (b.lat - latitude) ** 2 + (b.lon - longitude) ** 2;
      return da - db;
    });
    return { pins: ranked.slice(0, MAX_FULL_PINS), dots: ranked.slice(MAX_FULL_PINS) };
  }, [markers]);

  const handleMapPress = useCallback(
    (_e: MapPressEvent) => {
      onPressMap?.();
    },
    [onPressMap],
  );

  return (
    <MapView
      ref={mapRef}
      style={StyleSheet.absoluteFill}
      initialRegion={initialRegion ?? DEFAULT_REGION}
      onRegionChangeComplete={onRegionChangeComplete}
      onMapReady={() => void loadForRegion(regionRef.current)}
      onPress={handleMapPress}
      mapType={source.mapType}
      // Satellite and terrain carry their own imagery; restyling them would
      // just wash the imagery out, so the palette applies to the 2D map only.
      customMapStyle={source.styled ? (theme === 'dark' ? DARK_MAP_STYLE : LIGHT_MAP_STYLE) : []}
      showsUserLocation={false}
      showsMyLocationButton={false}
      showsCompass={false}
      showsPointsOfInterests={false}
      showsBuildings={layer === '2d'}
      toolbarEnabled={false}
      rotateEnabled={false}
      pitchEnabled={false}
      loadingEnabled
      loadingBackgroundColor={c.bg2}
      loadingIndicatorColor={c.gold}
    >
      {/* Dotted gold approach line (Screen 3) */}
      {userPosition && routeTo && (
        <Polyline
          coordinates={[
            { latitude: userPosition.lat, longitude: userPosition.lon },
            { latitude: routeTo.lat, longitude: routeTo.lon },
          ]}
          strokeColor={c.gold}
          strokeWidth={2.5}
          lineDashPattern={[6, 8]}
          zIndex={2}
        />
      )}

      {/* Context dots for markers past the pin budget */}
      {dots.map((m) => (
        <Marker
          key={`dot-${m.id}`}
          coordinate={{ latitude: m.lat, longitude: m.lon }}
          anchor={{ x: 0.5, y: 0.5 }}
          tracksViewChanges={false}
          pointerEvents="none"
          zIndex={1}
        >
          <View style={[styles.dot, { backgroundColor: c.poiDot }]} />
        </Marker>
      ))}

      {/* Historic marker pins */}
      {pins.map((m) => (
        <Marker
          key={m.id}
          identifier={m.id}
          coordinate={{ latitude: m.lat, longitude: m.lon }}
          // Anchored at the base of the post, so the pin points at the location.
          anchor={{ x: 0.5, y: 1 }}
          tracksViewChanges={selectedId === m.id}
          onPress={(e) => {
            e.stopPropagation();
            onSelectMarker?.(m);
          }}
          zIndex={selectedId === m.id ? 10 : 3}
        >
          <MarkerPin state={m.state} selected={selectedId === m.id} />
        </Marker>
      ))}

      {/* User location — gold dot with a pulsing ring */}
      {userPosition && (
        <Marker
          coordinate={{ latitude: userPosition.lat, longitude: userPosition.lon }}
          anchor={{ x: 0.5, y: 0.5 }}
          tracksViewChanges={false}
          zIndex={20}
        >
          <UserDot color={c.gold} surface={c.bg} heading={userPosition.heading ?? null} />
        </Marker>
      )}
    </MapView>
  );
});

/** Gold location dot. A heading arrow appears once the device reports a bearing. */
function UserDot({
  color,
  surface,
  heading,
}: {
  color: string;
  surface: string;
  heading: number | null;
}) {
  return (
    <View style={styles.userWrap}>
      <View style={[styles.userRing, { borderColor: color }]} />
      {heading != null && (
        <View
          style={[
            styles.headingWrap,
            { transform: [{ rotate: `${heading}deg` }] },
          ]}
        >
          <View style={[styles.headingArrow, { borderBottomColor: color }]} />
        </View>
      )}
      <View style={[styles.userDot, { backgroundColor: color, borderColor: surface }]} />
    </View>
  );
}

/** Top-right control that cycles 2D → Satellite → Topo. */
export function LayerToggle({
  layer,
  onChange,
}: {
  layer: MapLayerId;
  onChange: (next: MapLayerId) => void;
}) {
  const c = useColors();
  const index = MAP_LAYERS.findIndex((l) => l.id === layer);
  const current = MAP_LAYERS[index < 0 ? 0 : index];
  const next = MAP_LAYERS[(index + 1) % MAP_LAYERS.length];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Map layer: ${current.label}. Tap for ${next.label}.`}
      onPress={() => onChange(next.id)}
      style={({ pressed }) => [
        styles.layerToggle,
        { backgroundColor: c.surf, borderColor: c.borderG, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Text style={[styles.layerLabel, { color: c.gold }]}>{current.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dot: { width: 5, height: 5, borderRadius: 2.5, opacity: 0.8 },
  userWrap: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  userRing: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    opacity: 0.35,
  },
  userDot: { width: 13, height: 13, borderRadius: 6.5, borderWidth: 2 },
  headingWrap: { position: 'absolute', width: 34, height: 34, alignItems: 'center' },
  headingArrow: {
    width: 0,
    height: 0,
    borderLeftWidth: 5,
    borderRightWidth: 5,
    borderBottomWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    marginTop: -3,
  },
  layerToggle: {
    minWidth: 62,
    paddingHorizontal: SPACE.md,
    paddingVertical: SPACE.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: 'center',
    ...Platform.select({
      android: { elevation: 4 },
      default: {
        shadowColor: '#000',
        shadowOpacity: 0.3,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
      },
    }),
  },
  layerLabel: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: TYPE.smallCaps,
    letterSpacing: TYPE.smallCaps * 0.1,
    textTransform: 'uppercase',
  },
});
