import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import Constants, { ExecutionEnvironment } from 'expo-constants';

export const BACKGROUND_LOCATION_TASK = 'waymark-background-location';

/**
 * Expo Go cannot run background location or a foreground service — those live
 * in native code that only a development build or a release APK contains.
 * Rather than crash or silently do nothing, the app detects the environment and
 * degrades to a foreground-only watch, and the Settings screen says so.
 */
export const IS_EXPO_GO =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

export type PermissionState = {
  foreground: boolean;
  background: boolean;
  /** False in Expo Go — background alerts are unavailable regardless of grants. */
  backgroundSupported: boolean;
};

export async function getPermissionState(): Promise<PermissionState> {
  const fg = await Location.getForegroundPermissionsAsync();
  let bg = { granted: false } as { granted: boolean };
  try {
    bg = await Location.getBackgroundPermissionsAsync();
  } catch {
    // Throws in Expo Go; treated as not granted.
  }
  return {
    foreground: fg.granted,
    background: bg.granted,
    backgroundSupported: !IS_EXPO_GO,
  };
}

/** Step 1 of the spec's permission ladder. Required before anything else. */
export async function requestForegroundPermission(): Promise<boolean> {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  return granted;
}

/**
 * Step 2. Android 10+ shows this as a separate dialog and only accepts it after
 * foreground is already granted, which is why it is never bundled with step 1.
 */
export async function requestBackgroundPermission(): Promise<boolean> {
  if (IS_EXPO_GO) return false;
  const fg = await Location.getForegroundPermissionsAsync();
  if (!fg.granted) return false;
  try {
    const { granted } = await Location.requestBackgroundPermissionsAsync();
    return granted;
  } catch {
    return false;
  }
}

export async function getCurrentPosition(): Promise<Location.LocationObject | null> {
  try {
    return await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
  } catch {
    try {
      return await Location.getLastKnownPositionAsync();
    } catch {
      return null;
    }
  }
}

/**
 * Foreground position stream. Used by the map, the Explore distance sort, and —
 * when background location isn't available — the proximity check itself.
 */
export async function watchPosition(
  onUpdate: (loc: Location.LocationObject) => void,
  options?: Partial<Location.LocationOptions>,
): Promise<Location.LocationSubscription | null> {
  const fg = await Location.getForegroundPermissionsAsync();
  if (!fg.granted) return null;
  try {
    return await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.BestForNavigation,
        timeInterval: 5_000,
        distanceInterval: 25,
        ...options,
      },
      onUpdate,
    );
  } catch {
    return null;
  }
}

export type BackgroundStartResult =
  | { ok: true }
  | { ok: false; reason: 'expo-go' | 'permission' | 'error'; detail?: string };

/**
 * Starts the background location task that drives screen-off alerts.
 *
 * The task itself is defined in services/proximity.ts — TaskManager requires
 * the definition to be registered at module load, before this ever runs.
 */
export async function startBackgroundLocation(): Promise<BackgroundStartResult> {
  if (IS_EXPO_GO) return { ok: false, reason: 'expo-go' };

  const bg = await Location.getBackgroundPermissionsAsync().catch(() => ({ granted: false }));
  if (!bg.granted) return { ok: false, reason: 'permission' };

  if (!TaskManager.isTaskDefined(BACKGROUND_LOCATION_TASK)) {
    return { ok: false, reason: 'error', detail: 'Task not registered' };
  }

  const already = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK).catch(
    () => false,
  );
  if (already) return { ok: true };

  try {
    await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
      accuracy: Location.Accuracy.Balanced,
      // Spec: poll roughly every 30 s while moving.
      timeInterval: 30_000,
      distanceInterval: 100,
      deferredUpdatesInterval: 30_000,
      deferredUpdatesDistance: 100,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'Waymark is watching for markers',
        notificationBody: 'Tap to open. Turn off background alerts in Settings.',
        notificationColor: '#C9A84C',
        killServiceOnDestroy: false,
      },
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: 'error', detail: String(err) };
  }
}

export async function stopBackgroundLocation(): Promise<void> {
  try {
    const running = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    if (running) await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
  } catch {
    // Not running, or unsupported in this environment — nothing to stop.
  }
}

export async function isBackgroundLocationRunning(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
  } catch {
    return false;
  }
}
