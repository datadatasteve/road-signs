import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import {
  METERS_PER_FOOT,
  METERS_PER_MILE,
  getExclusionZones,
  getMarkersInBounds,
  getSettings,
  haversineMeters,
  pruneAlertHistory,
  recordAlert,
  wasRecentlyAlerted,
  type ExclusionZone,
  type Marker,
  type MarkerWithDistance,
} from '@/services/database';
import { BACKGROUND_LOCATION_TASK } from '@/services/location';
import { notifyMarkerNearby } from '@/services/notifications';

/** One degree of latitude in meters — constant enough for alert distances. */
const METERS_PER_DEG_LAT = 111_320;

/**
 * Converts an alert radius into a lat/lon box.
 *
 * Longitude degrees shrink as you move away from the equator, so the longitude
 * half-width gets a cos(lat) correction — without it the box is far too narrow
 * in the northern US and markers get missed.
 */
export function boundsForRadius(
  lat: number,
  lon: number,
  radiusMeters: number,
): { south: number; west: number; north: number; east: number } {
  const dLat = radiusMeters / METERS_PER_DEG_LAT;
  const cosLat = Math.max(Math.cos((lat * Math.PI) / 180), 0.01); // guard at the poles
  const dLon = radiusMeters / (METERS_PER_DEG_LAT * cosLat);
  return { south: lat - dLat, west: lon - dLon, north: lat + dLat, east: lon + dLon };
}

export type TravelMode = 'driving' | 'walking';

/** Resolves the configured alert radius, in meters, for the active travel mode. */
export function alertRadiusMeters(
  settings: Record<string, string>,
  mode: TravelMode,
): number {
  if (mode === 'walking') {
    const feet = Number(settings.alert_distance_walking ?? '500');
    return (Number.isFinite(feet) ? feet : 500) * METERS_PER_FOOT;
  }
  const miles = Number(settings.alert_distance_driving ?? '1');
  return (Number.isFinite(miles) ? miles : 1) * METERS_PER_MILE;
}

/* ------------------------------------------------------------------ */
/* Category filtering                                                  */
/* ------------------------------------------------------------------ */

/**
 * A marker passes the user's category filter if any of its classifications is
 * enabled — or if it has none at all.
 *
 * The permissive treatment of unclassified markers is deliberate: era and
 * category are derived heuristically from text OSM often doesn't carry, so a
 * strict rule would silently suppress the majority of real markers. Better to
 * announce an unlabelled marker than to hide it.
 */
export function passesCategoryFilter(marker: Marker, enabled: string[]): boolean {
  // Every axis the marker actually carries. v3 added conflict/decade, and the
  // alert chips draw from category + conflict.
  const axes = [marker.category, marker.conflict, marker.era, marker.subcategory].filter(
    (v): v is string => !!v,
  );
  if (axes.length === 0) return true;
  if (enabled.length === 0) return false;
  return axes.some((v) => enabled.includes(v));
}

/* ------------------------------------------------------------------ */
/* Exclusion zones                                                     */
/* ------------------------------------------------------------------ */

export function pointInPolygon(
  lat: number,
  lon: number,
  polygon: Array<[number, number]>,
): boolean {
  // Ray casting; polygon points are [lat, lon].
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [latI, lonI] = polygon[i];
    const [latJ, lonJ] = polygon[j];
    const intersects =
      lonI > lon !== lonJ > lon &&
      lat < ((latJ - latI) * (lon - lonI)) / (lonJ - lonI) + latI;
    if (intersects) inside = !inside;
  }
  return inside;
}

type PlaceContext = { postalCode: string | null; city: string | null };

let placeCache: { lat: number; lon: number; place: PlaceContext } | null = null;

/**
 * Resolves the current zip/city so zip- and city-type exclusion zones can be
 * evaluated. Cached until the user has moved ~2 km, because the device geocoder
 * is slow and this runs on every background tick.
 */
async function getPlaceContext(lat: number, lon: number): Promise<PlaceContext> {
  if (placeCache && haversineMeters(lat, lon, placeCache.lat, placeCache.lon) < 2000) {
    return placeCache.place;
  }
  let place: PlaceContext = { postalCode: null, city: null };
  try {
    const results = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon });
    const first = results[0];
    if (first) {
      place = {
        postalCode: first.postalCode ?? null,
        city: first.city ?? first.subregion ?? null,
      };
    }
  } catch {
    // No geocoder available offline — zip/city zones simply can't match, which
    // fails open (the user still gets alerts) rather than closed.
  }
  placeCache = { lat, lon, place };
  return place;
}

export async function isInExclusionZone(
  lat: number,
  lon: number,
  zones?: ExclusionZone[],
): Promise<boolean> {
  const list = zones ?? (await getExclusionZones());
  if (list.length === 0) return false;

  const polygons = list.filter((z) => z.type === 'polygon');
  for (const zone of polygons) {
    try {
      const coords = JSON.parse(zone.value) as Array<[number, number]>;
      if (Array.isArray(coords) && coords.length >= 3 && pointInPolygon(lat, lon, coords)) {
        return true;
      }
    } catch {
      // Malformed polygon; skip rather than block alerts entirely.
    }
  }

  const needsPlace = list.some((z) => z.type === 'zip' || z.type === 'city');
  if (!needsPlace) return false;

  const place = await getPlaceContext(lat, lon);
  for (const zone of list) {
    if (zone.type === 'zip' && place.postalCode && zone.value.trim() === place.postalCode.trim()) {
      return true;
    }
    if (
      zone.type === 'city' &&
      place.city &&
      zone.value.trim().toLowerCase() === place.city.trim().toLowerCase()
    ) {
      return true;
    }
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* The proximity check                                                 */
/* ------------------------------------------------------------------ */

export type ProximityResult = {
  /** Everything inside the radius that passed the filters, nearest first. */
  candidates: MarkerWithDistance[];
  /** The one that should be announced, if any. */
  alert: MarkerWithDistance | null;
  radiusMeters: number;
  suppressedByExclusionZone: boolean;
};

/**
 * Finds markers within the alert radius that the user hasn't already been told
 * about. Pure query + filter — it does not notify or speak; callers decide.
 */
export async function checkProximity(
  lat: number,
  lon: number,
  opts?: { mode?: TravelMode; ignoreAlertHistory?: boolean },
): Promise<ProximityResult> {
  const settings = await getSettings();
  const mode = opts?.mode ?? ((settings.travel_mode as TravelMode) || 'driving');
  const radiusMeters = alertRadiusMeters(settings, mode);

  const { south, west, north, east } = boundsForRadius(lat, lon, radiusMeters);
  const rows = await getMarkersInBounds(south, west, north, east, 200);

  let enabled: string[] = [];
  try {
    enabled = JSON.parse(settings.categories_enabled) as string[];
  } catch {
    enabled = [];
  }

  const withDistance: MarkerWithDistance[] = rows
    .map((m) => ({ ...m, distance_m: haversineMeters(lat, lon, m.lat, m.lon) }))
    // The bounding box is a square; trim it to an actual circle.
    .filter((m) => m.distance_m <= radiusMeters)
    .filter((m) => passesCategoryFilter(m, enabled))
    .sort((a, b) => a.distance_m - b.distance_m);

  const suppressed = await isInExclusionZone(lat, lon);
  if (suppressed) {
    return { candidates: withDistance, alert: null, radiusMeters, suppressedByExclusionZone: true };
  }

  let alert: MarkerWithDistance | null = null;
  if (!opts?.ignoreAlertHistory) {
    for (const m of withDistance) {
      if (!(await wasRecentlyAlerted(m.id))) {
        alert = m;
        break;
      }
    }
  } else {
    alert = withDistance[0] ?? null;
  }

  return { candidates: withDistance, alert, radiusMeters, suppressedByExclusionZone: false };
}

/**
 * Background path: check, notify, and mark as alerted.
 *
 * Kept separate from `checkProximity` so the foreground UI can poll for
 * candidates as often as it likes without ever firing a notification or
 * burning the once-per-24h alert budget for a marker.
 */
export async function runBackgroundProximityCheck(lat: number, lon: number): Promise<void> {
  const settings = await getSettings();
  if (settings.notifications_enabled !== 'true') return;
  if (settings.background_alerts_enabled !== 'true') return;

  await pruneAlertHistory();

  const { alert } = await checkProximity(lat, lon);
  if (!alert) return;

  await recordAlert(alert.id);
  await notifyMarkerNearby(
    alert,
    alert.distance_m / METERS_PER_MILE,
    settings.sound_enabled === 'true',
  );
}

/* ------------------------------------------------------------------ */
/* Background task definition                                          */
/* ------------------------------------------------------------------ */

/**
 * TaskManager requires task definitions to be registered when the JS bundle
 * loads, before any screen mounts — hence a bare module-scope call. Importing
 * this module for its side effect is how the task gets defined.
 */
try {
  if (!TaskManager.isTaskDefined(BACKGROUND_LOCATION_TASK)) {
    TaskManager.defineTask<{ locations: Location.LocationObject[] }>(
      BACKGROUND_LOCATION_TASK,
      async ({ data, error }) => {
        if (error) return;
        const location = data?.locations?.[data.locations.length - 1];
        if (!location) return;
        try {
          await runBackgroundProximityCheck(location.coords.latitude, location.coords.longitude);
        } catch {
          // A background task that throws gets killed by the OS. Swallow and
          // wait for the next tick rather than losing the registration.
        }
      },
    );
  }
} catch {
  // Registration is impossible in environments without the native task runner.
  // This runs at module scope in a file a route imports, so it must never
  // throw: one throw here takes the whole route tree down with it.
}
