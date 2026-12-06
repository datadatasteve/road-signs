import { useCallback, useEffect, useRef, useState } from 'react';
import type * as Location from 'expo-location';

import { haversineMeters, type MarkerWithDistance } from '@/services/database';
import { getCurrentPosition, watchPosition } from '@/services/location';
import { checkProximity } from '@/services/proximity';
import { useAlertSettings } from '@/hooks/useAlertSettings';

/** Re-query only after the user has moved this far. */
const REQUERY_DISTANCE_M = 150;

export type NearbyState = {
  position: Location.LocationObject | null;
  /** Markers inside the alert radius, nearest first. */
  nearby: MarkerWithDistance[];
  /** The nearest one not yet alerted on this trip, if any. */
  approaching: MarkerWithDistance | null;
  radiusMeters: number;
  loading: boolean;
  /** True while a location fix is still being acquired. */
  awaitingFix: boolean;
  refresh: () => Promise<void>;
};

/**
 * Reactive proximity query. Watches position, and re-runs the bounding-box
 * lookup whenever the user has moved far enough for the answer to change —
 * not on every GPS tick, which on a highway is several times a second.
 */
export function useNearbyMarkers(enabled = true): NearbyState {
  const { travelMode, settings } = useAlertSettings();
  const [position, setPosition] = useState<Location.LocationObject | null>(null);
  const [nearby, setNearby] = useState<MarkerWithDistance[]>([]);
  const [approaching, setApproaching] = useState<MarkerWithDistance | null>(null);
  const [radiusMeters, setRadiusMeters] = useState(1609.344);
  const [loading, setLoading] = useState(true);
  const [awaitingFix, setAwaitingFix] = useState(true);

  const lastQueryAt = useRef<{ lat: number; lon: number } | null>(null);
  const inFlight = useRef(false);

  const runQuery = useCallback(
    async (lat: number, lon: number) => {
      if (inFlight.current) return;
      inFlight.current = true;
      try {
        const result = await checkProximity(lat, lon, { mode: travelMode });
        setNearby(result.candidates);
        setApproaching(result.alert);
        setRadiusMeters(result.radiusMeters);
        lastQueryAt.current = { lat, lon };
      } catch {
        // A failed query shouldn't wipe the last good result off the screen.
      } finally {
        inFlight.current = false;
        setLoading(false);
      }
    },
    [travelMode],
  );

  const refresh = useCallback(async () => {
    const pos = position ?? (await getCurrentPosition());
    if (!pos) return;
    lastQueryAt.current = null; // force
    await runQuery(pos.coords.latitude, pos.coords.longitude);
  }, [position, runQuery]);

  useEffect(() => {
    if (!enabled) return;
    let subscription: Location.LocationSubscription | null = null;
    let cancelled = false;

    const handle = (loc: Location.LocationObject) => {
      if (cancelled) return;
      setPosition(loc);
      setAwaitingFix(false);
      const { latitude, longitude } = loc.coords;
      const last = lastQueryAt.current;
      if (!last || haversineMeters(latitude, longitude, last.lat, last.lon) > REQUERY_DISTANCE_M) {
        void runQuery(latitude, longitude);
      }
    };

    (async () => {
      const initial = await getCurrentPosition();
      if (initial && !cancelled) handle(initial);
      else if (!cancelled) setLoading(false);

      subscription = await watchPosition(handle);
      if (cancelled) subscription?.remove();
    })();

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [enabled, runQuery]);

  // Alert distance or category filters changed — the current answer is stale.
  useEffect(() => {
    if (!position) return;
    void runQuery(position.coords.latitude, position.coords.longitude);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.alert_distance_driving, settings.alert_distance_walking, settings.categories_enabled, travelMode]);

  return { position, nearby, approaching, radiusMeters, loading, awaitingFix, refresh };
}
