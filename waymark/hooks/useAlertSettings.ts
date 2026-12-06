import { useCallback, useEffect, useState } from 'react';

import { ALL_FILTERS } from '@/constants/categories';
import {
  DEFAULT_SETTINGS,
  getSettings,
  setSetting,
  type SettingsMap,
} from '@/services/database';

/**
 * Settings live in SQLite, but every screen needs to see a change immediately.
 * A module-level subscriber list keeps all mounted copies of this hook in sync
 * without pulling in a state library.
 */
let cache: SettingsMap | null = null;
let subscribers: Array<(s: SettingsMap) => void> = [];

function broadcast(next: SettingsMap) {
  cache = next;
  for (const fn of subscribers) fn(next);
}

export async function refreshSettings(): Promise<SettingsMap> {
  const next = await getSettings();
  broadcast(next);
  return next;
}

export type AlertSettings = {
  settings: SettingsMap;
  loading: boolean;
  update: (key: string, value: string) => Promise<void>;
  /** Parsed convenience views over the raw string map. */
  enabledCategories: string[];
  toggleCategory: (name: string) => Promise<void>;
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  ttsEnabled: boolean;
  voiceEnabled: boolean;
  backgroundAlertsEnabled: boolean;
  travelMode: 'driving' | 'walking';
  drivingMiles: number;
  walkingFeet: number;
};

export function useAlertSettings(): AlertSettings {
  const [settings, setSettings] = useState<SettingsMap>(cache ?? DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(cache === null);

  useEffect(() => {
    const onChange = (s: SettingsMap) => setSettings(s);
    subscribers.push(onChange);
    if (cache === null) {
      void refreshSettings().finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
    return () => {
      subscribers = subscribers.filter((fn) => fn !== onChange);
    };
  }, []);

  const update = useCallback(async (key: string, value: string) => {
    // Optimistic: the UI shouldn't wait on a disk write to flip a switch.
    broadcast({ ...(cache ?? DEFAULT_SETTINGS), [key]: value });
    await setSetting(key, value);
  }, []);

  const enabledCategories = parseCategories(settings.categories_enabled);

  const toggleCategory = useCallback(
    async (name: string) => {
      const current = parseCategories((cache ?? DEFAULT_SETTINGS).categories_enabled);
      const next = current.includes(name)
        ? current.filter((c) => c !== name)
        : [...current, name];
      await update('categories_enabled', JSON.stringify(next));
    },
    [update],
  );

  return {
    settings,
    loading,
    update,
    enabledCategories,
    toggleCategory,
    notificationsEnabled: settings.notifications_enabled === 'true',
    soundEnabled: settings.sound_enabled === 'true',
    ttsEnabled: settings.tts_enabled === 'true',
    voiceEnabled: settings.voice_commands_enabled === 'true',
    backgroundAlertsEnabled: settings.background_alerts_enabled === 'true',
    travelMode: settings.travel_mode === 'walking' ? 'walking' : 'driving',
    drivingMiles: Number(settings.alert_distance_driving) || 1,
    walkingFeet: Number(settings.alert_distance_walking) || 500,
  };
}

function parseCategories(raw: string | undefined): string[] {
  if (!raw) return [...ALL_FILTERS];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as string[]) : [...ALL_FILTERS];
  } catch {
    return [...ALL_FILTERS];
  }
}
