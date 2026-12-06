import rawBoundaries from '@/assets/data/stateBoundaries.json';

/**
 * State attribution from coordinates.
 *
 * `markers.state` drives the sign color and the state badge, and OSM nodes
 * almost never carry a state tag, so it has to be derived. Bounding boxes are
 * the obvious cheap approach and they are wrong exactly where it matters:
 * Philadelphia lands in New Jersey's box, Cincinnati in Kentucky's, and river
 * borders are precisely where markers cluster.
 *
 * Asking Overpass to do it (`area["ISO3166-2"="US-PA"]`) is exact but took
 * three minutes for one state when measured — over an hour for a national
 * import. So the boundaries ship with the app instead: simplified US Census
 * state outlines, coordinates rounded to 4 decimal places (~11 m), outer rings
 * only. 249 KB, no network, and a lookup costs about 2 microseconds.
 */

export type Bounds = readonly [number, number, number, number];

type StateBoundary = {
  abbr: string;
  /** [south, west, north, east] — a cheap reject before any ray casting. */
  bbox: Bounds;
  /** Outer rings, flattened as [lon, lat, lon, lat, …]. */
  rings: number[][];
};

const BOUNDARIES = rawBoundaries as unknown as StateBoundary[];

/** Ray casting over a flattened ring. */
function inRing(lon: number, lat: number, ring: number[]): boolean {
  let inside = false;
  const n = ring.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[i * 2];
    const yi = ring[i * 2 + 1];
    const xj = ring[j * 2];
    const yj = ring[j * 2 + 1];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Two-letter state for a coordinate, or null when the point is outside every
 * state (offshore, or over the border into Canada or Mexico).
 */
export function stateFromCoords(lat: number, lon: number): string | null {
  for (const state of BOUNDARIES) {
    const [s, w, n, e] = state.bbox;
    if (lat < s || lat > n || lon < w || lon > e) continue;
    for (const ring of state.rings) {
      if (inRing(lon, lat, ring)) return state.abbr;
    }
  }
  return null;
}

/** Bounding box of a state, for zooming the map to it. */
export function boundsForState(abbr: string): Bounds | null {
  return BOUNDARIES.find((s) => s.abbr === abbr.toUpperCase())?.bbox ?? null;
}

export const KNOWN_STATES: string[] = BOUNDARIES.map((s) => s.abbr);

/**
 * Download tiles covering the US.
 *
 * Overpass times out on a single country-sized query, so the import walks these
 * one at a time. Bounding-box queries hit Overpass's spatial index directly,
 * which is why this takes minutes rather than the hours a per-state area query
 * would; state attribution is then done locally against the real boundaries.
 */
export const US_DOWNLOAD_TILES: Array<{ id: string; label: string; bounds: Bounds }> = [
  { id: 'northeast',     label: 'Northeast',         bounds: [40.4, -80.6, 47.5, -66.9] },
  { id: 'mid-atlantic',  label: 'Mid-Atlantic',      bounds: [38.0, -80.6, 40.4, -73.9] },
  { id: 'appalachia',    label: 'Appalachia',        bounds: [36.5, -84.0, 40.7, -77.7] },
  { id: 'carolinas',     label: 'Carolinas',         bounds: [32.0, -84.4, 36.6, -75.4] },
  { id: 'deep-south',    label: 'Deep South',        bounds: [24.4, -88.5, 32.1, -79.9] },
  { id: 'gulf',          label: 'Gulf Coast',        bounds: [28.9, -94.1, 35.1, -88.0] },
  { id: 'ohio-valley',   label: 'Ohio Valley',       bounds: [36.9, -89.6, 42.4, -80.5] },
  { id: 'great-lakes',   label: 'Great Lakes',       bounds: [41.6, -92.9, 49.4, -82.4] },
  { id: 'upper-plains',  label: 'Upper Plains',      bounds: [42.4, -104.1, 49.4, -89.4] },
  { id: 'lower-plains',  label: 'Lower Plains',      bounds: [33.6, -104.1, 42.4, -89.0] },
  { id: 'texas',         label: 'Texas',             bounds: [25.8, -106.7, 36.6, -93.5] },
  { id: 'n-rockies',     label: 'Northern Rockies',  bounds: [41.9, -117.3, 49.1, -104.0] },
  { id: 'southwest',     label: 'Southwest',         bounds: [31.3, -114.9, 42.1, -102.0] },
  { id: 'pacific-nw',    label: 'Pacific Northwest', bounds: [41.9, -124.9, 49.1, -116.4] },
  { id: 'california',    label: 'California',        bounds: [32.5, -124.5, 42.1, -114.1] },
  { id: 'alaska',        label: 'Alaska',            bounds: [51.2, -172.0, 71.5, -129.9] },
  { id: 'hawaii',        label: 'Hawaii',            bounds: [18.9, -160.3, 22.3, -154.8] },
];
