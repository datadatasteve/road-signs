import { useCallback, useEffect, useRef, useState } from 'react';
import type * as Location from 'expo-location';

/**
 * Driving mode — the single most important distinction in the app.
 *
 * Two states with completely different audio behaviour:
 *
 *   Driving  — a marker coming into range raises an alert and reads itself
 *              aloud, because the user's hands and eyes are busy.
 *   Browsing — tapping a pin opens its sheet in silence. Audio only ever
 *              starts because the user pressed Listen.
 *
 * v1 had no such distinction: proximity alerts fired whenever the app was open.
 * Standing still in a marker-dense town meant constant unprompted speech, and
 * dismissing one alert immediately latched the next — an endless read-aloud
 * loop with no way out but leaving the screen.
 *
 * Driving is inferred from GPS speed and can always be overridden by hand,
 * because inference is never certain enough to take the controls away.
 */

/** ~11 mph. Above a brisk cycle, below any plausible walking pace. */
const DRIVING_SPEED_MPS = 5;

/** Below this the user is treated as stopped. Hysteresis: prevents flapping at a light. */
const STOPPED_SPEED_MPS = 1.5;

/** How long a stop is tolerated before driving mode releases — traffic lights, gas. */
const STOP_GRACE_MS = 90_000;

export type DrivingOverride = 'auto' | 'on' | 'off';

export type DrivingMode = {
  /** True when proximity alerts and auto-read are permitted. */
  isDriving: boolean;
  /** What the speed sensor alone thinks, ignoring any override. */
  detected: boolean;
  override: DrivingOverride;
  setOverride: (next: DrivingOverride) => void;
  /** Current speed in mph, or null when the device isn't reporting it. */
  speedMph: number | null;
};

export function useDrivingMode(position: Location.LocationObject | null): DrivingMode {
  const [override, setOverride] = useState<DrivingOverride>('auto');
  const [detected, setDetected] = useState(false);
  const [speedMph, setSpeedMph] = useState<number | null>(null);
  const lastMovingAt = useRef<number>(0);

  useEffect(() => {
    // expo-location reports -1 (or null) when speed is unavailable, which is
    // not the same as zero — treat it as "unknown", never as "stopped".
    const raw = position?.coords.speed;
    const speed = typeof raw === 'number' && raw >= 0 ? raw : null;
    setSpeedMph(speed === null ? null : speed * 2.23694);

    if (speed === null) return;

    const now = Date.now();
    if (speed >= DRIVING_SPEED_MPS) {
      lastMovingAt.current = now;
      setDetected(true);
      return;
    }
    if (speed <= STOPPED_SPEED_MPS) {
      // Only drop out of driving mode after a sustained stop, so a red light
      // doesn't silence the next marker.
      if (lastMovingAt.current === 0 || now - lastMovingAt.current > STOP_GRACE_MS) {
        setDetected(false);
      }
    }
  }, [position]);

  const isDriving = override === 'on' ? true : override === 'off' ? false : detected;

  const set = useCallback((next: DrivingOverride) => setOverride(next), []);

  return { isDriving, detected, override, setOverride: set, speedMph };
}
