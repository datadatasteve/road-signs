import { Platform } from 'react-native';

import { IS_EXPO_GO } from '@/services/location';
import type { Marker } from '@/services/database';

/**
 * Notification delivery.
 *
 * `expo-notifications` is loaded lazily and behind try/catch, never as a
 * top-level import. On Android since SDK 53 the module *throws while being
 * imported* inside Expo Go, and a throw at module scope in a route file takes
 * the entire route down — expo-router then reports every screen as "missing the
 * required default export" and the app dies on a null ErrorBoundary. One static
 * import is enough to do that, so there are none here.
 *
 * Everything below is a no-op when the module is unavailable. Foreground alerts
 * (banner + read-aloud) don't depend on it and keep working in Expo Go.
 */

export const MARKER_CHANNEL_ID = 'waymark-markers';
export const MARKER_CATEGORY_ID = 'waymark-marker-alert';

export type NotificationAction = 'more_info' | 'navigate' | 'skip';

/** What a tapped notification hands back to the app. */
export type NotificationResponsePayload = {
  action: string;
  markerId?: string;
  lat?: number;
  lon?: number;
  name?: string;
};

type NotificationsModule = typeof import('expo-notifications');

let moduleCache: NotificationsModule | null | undefined;

function loadNotifications(): NotificationsModule | null {
  if (moduleCache !== undefined) return moduleCache;
  if (IS_EXPO_GO) {
    moduleCache = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    moduleCache = require('expo-notifications') as NotificationsModule;
  } catch {
    moduleCache = null;
  }
  return moduleCache;
}

export function areNotificationsSupported(): boolean {
  return loadNotifications() !== null;
}

/** Why notifications are unavailable, for the Settings screen. */
export function notificationsUnavailableReason(): string | null {
  if (IS_EXPO_GO) {
    return 'Notifications need a development build — Expo Go dropped Android notification support in SDK 53.';
  }
  return loadNotifications() ? null : 'The notifications module failed to load on this device.';
}

let configured = false;

export async function configureNotifications(soundEnabled: boolean): Promise<void> {
  const N = loadNotifications();
  if (!N || configured) return;
  configured = true;

  try {
    N.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: soundEnabled,
        shouldSetBadge: false,
      }),
    });

    if (Platform.OS === 'android') {
      await N.setNotificationChannelAsync(MARKER_CHANNEL_ID, {
        name: 'Marker alerts',
        importance: N.AndroidImportance.HIGH,
        lightColor: '#C9A84C',
        vibrationPattern: [0, 200, 100, 200],
        sound: soundEnabled ? 'default' : null,
        lockscreenVisibility: N.AndroidNotificationVisibility.PUBLIC,
      });
    }

    // The three action buttons the spec puts on the notification.
    await N.setNotificationCategoryAsync(MARKER_CATEGORY_ID, [
      { identifier: 'more_info', buttonTitle: 'More Info', options: { opensAppToForeground: true } },
      { identifier: 'navigate', buttonTitle: 'Navigate', options: { opensAppToForeground: true } },
      { identifier: 'skip', buttonTitle: 'Skip', options: { opensAppToForeground: false } },
    ]);
  } catch {
    // Leave `configured` true — retrying a failing setup on every launch just
    // burns time. Delivery below is guarded anyway.
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  const N = loadNotifications();
  if (!N) return false;
  try {
    const existing = await N.getPermissionsAsync();
    if (existing.granted) return true;
    const req = await N.requestPermissionsAsync();
    return req.granted;
  } catch {
    return false;
  }
}

export async function hasNotificationPermission(): Promise<boolean> {
  const N = loadNotifications();
  if (!N) return false;
  try {
    return (await N.getPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/**
 * Subscribes to notification taps. Returns an unsubscribe function that is safe
 * to call whether or not a subscription was actually made.
 */
export function addNotificationResponseListener(
  handler: (payload: NotificationResponsePayload) => void,
): () => void {
  const N = loadNotifications();
  if (!N) return () => {};
  try {
    const sub = N.addNotificationResponseReceivedListener((response) => {
      const data = (response.notification.request.content.data ?? {}) as Record<string, unknown>;
      handler({
        action: response.actionIdentifier,
        markerId: typeof data.markerId === 'string' ? data.markerId : undefined,
        lat: typeof data.lat === 'number' ? data.lat : undefined,
        lon: typeof data.lon === 'number' ? data.lon : undefined,
        name: typeof data.name === 'string' ? data.name : undefined,
      });
    });
    return () => {
      try {
        sub.remove();
      } catch {
        /* already gone */
      }
    };
  } catch {
    return () => {};
  }
}

/** First sentence of the description, for the notification body. */
export function firstSentence(text: string | null | undefined): string {
  if (!text) return 'Tap to read this marker.';
  const trimmed = text.trim();
  const match = trimmed.match(/^.*?[.!?](?=\s|$)/);
  const sentence = (match ? match[0] : trimmed).trim();
  return sentence.length > 180 ? `${sentence.slice(0, 177)}…` : sentence;
}

/**
 * Fires the proximity alert. Title is the marker name, body is the first
 * sentence, and the payload carries enough to act on the buttons without
 * another database read at tap time.
 */
export async function notifyMarkerNearby(
  marker: Marker,
  distanceMiles: number,
  soundEnabled: boolean,
): Promise<void> {
  const N = loadNotifications();
  if (!N) return;
  try {
    await N.scheduleNotificationAsync({
      content: {
        title: marker.name,
        body: firstSentence(marker.description),
        subtitle: `${distanceMiles.toFixed(1)} mi ahead`,
        data: { markerId: marker.id, lat: marker.lat, lon: marker.lon, name: marker.name },
        categoryIdentifier: MARKER_CATEGORY_ID,
        sound: soundEnabled ? 'default' : undefined,
        ...(Platform.OS === 'android' ? { channelId: MARKER_CHANNEL_ID } : {}),
      },
      trigger: null, // immediate
    });
  } catch {
    // A failed notification must never take the background task down with it.
  }
}

export async function dismissAllMarkerNotifications(): Promise<void> {
  const N = loadNotifications();
  if (!N) return;
  try {
    await N.dismissAllNotificationsAsync();
  } catch {
    /* nothing presented */
  }
}
