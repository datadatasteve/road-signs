import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FONTS, RADIUS, SMALL_CAPS, SPACE, TYPE } from '@/constants/design';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Segmented';
import { useColors, useTheme, type ThemePreference } from '@/hooks/useTheme';
import { useAlertSettings } from '@/hooks/useAlertSettings';
import { clearAlertHistory, getMarkerCount, getSetting } from '@/services/database';
import { isRefreshDue } from '@/services/dataSync';
import {
  IS_EXPO_GO,
  getPermissionState,
  isBackgroundLocationRunning,
  startBackgroundLocation,
  stopBackgroundLocation,
} from '@/services/location';
import { notificationsUnavailableReason } from '@/services/notifications';
import { voiceUnavailableReason } from '@/services/voice';

export default function SettingsScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { preference, setPreference } = useTheme();
  const {
    settings, update, ttsEnabled, voiceEnabled, backgroundAlertsEnabled, travelMode,
  } = useAlertSettings();

  const [markerCount, setMarkerCount] = useState<number | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [bgRunning, setBgRunning] = useState(false);
  const [perms, setPerms] = useState({ foreground: false, background: false, backgroundSupported: !IS_EXPO_GO });
  const [refreshDue, setRefreshDue] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        setMarkerCount(await getMarkerCount());
        setLastUpdated((await getSetting('last_updated')) ?? null);
        setBgRunning(await isBackgroundLocationRunning());
        setPerms(await getPermissionState());
        setRefreshDue(await isRefreshDue());
      })();
    }, []),
  );

  const voiceBlocked = voiceUnavailableReason();
  const pushBlocked = notificationsUnavailableReason();

  const toggleBackground = useCallback(
    async (next: boolean) => {
      await update('background_alerts_enabled', String(next));
      if (next) {
        const result = await startBackgroundLocation();
        setBgRunning(result.ok);
      } else {
        await stopBackgroundLocation();
        setBgRunning(false);
      }
    },
    [update],
  );

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + SPACE.lg, paddingBottom: SPACE.xxl },
      ]}
    >
      <View style={styles.header}>
        <Text style={[styles.eyebrow, { color: c.gold }]}>Settings</Text>
        <Text style={[styles.title, { color: c.ink }]}>Waymark</Text>
      </View>

      <Section title="Alerts">
        <Row
          label="Alert settings"
          detail={
            travelMode === 'driving'
              ? `Driving · ${settings.alert_distance_driving} mi ahead`
              : `Walking · ${settings.alert_distance_walking} ft ahead`
          }
          onPress={() => router.push('/(tabs)/settings/alerts')}
        />
        {pushBlocked && (
          <Text style={[styles.note, { color: c.ink2 }]}>
            {pushBlocked} On-screen alerts and read-aloud work as normal.
          </Text>
        )}
        <ToggleRow
          label="Background alerts"
          detail={
            IS_EXPO_GO
              ? 'Unavailable in Expo Go — install the APK for screen-off alerts'
              : !perms.background
                ? 'Needs “Allow all the time” location permission'
                : bgRunning
                  ? 'Watching for markers while the screen is off'
                  : 'Off'
          }
          value={backgroundAlertsEnabled && bgRunning}
          disabled={IS_EXPO_GO || !perms.background}
          onValueChange={(v) => void toggleBackground(v)}
        />
      </Section>

      <Section title="Audio & Voice">
        <ToggleRow
          label="Read markers aloud"
          detail="Uses your phone’s built-in text-to-speech voice"
          value={ttsEnabled}
          onValueChange={(v) => void update('tts_enabled', String(v))}
        />
        <ToggleRow
          label="Voice commands"
          detail={voiceBlocked ?? 'Say “more info”, “navigate here”, or “skip” after an alert'}
          value={voiceEnabled && !voiceBlocked}
          disabled={!!voiceBlocked}
          onValueChange={(v) => void update('voice_commands_enabled', String(v))}
        />
      </Section>

      <Section title="Travel mode">
        <Segmented
          options={[
            { id: 'driving', label: 'Driving' },
            { id: 'walking', label: 'Walking / Biking' },
          ]}
          value={travelMode}
          onChange={(v) => void update('travel_mode', v)}
        />
      </Section>

      <Section title="Appearance">
        <Segmented
          options={[
            { id: 'dark', label: 'Dark' },
            { id: 'light', label: 'Light' },
            { id: 'system', label: 'System' },
          ]}
          value={preference}
          onChange={(v) => setPreference(v as ThemePreference)}
        />
      </Section>

      <Section title="Marker data">
        <Row
          label="Markers on this phone"
          detail={markerCount === null ? '—' : markerCount.toLocaleString()}
        />
        <Row
          label="Last updated"
          detail={
            lastUpdated
              ? `${new Date(Number(lastUpdated)).toLocaleDateString()}${refreshDue ? ' · refresh due' : ''}`
              : 'Never'
          }
        />
        <View style={styles.buttons}>
          <Button
            label="Download / update data"
            variant="secondary"
            onPress={() => router.push('/setup?refresh=1')}
            style={styles.flex}
          />
        </View>
        <View style={styles.buttons}>
          <Button
            label="Clear alert history"
            variant="ghost"
            compact
            onPress={() => void clearAlertHistory()}
            style={styles.flex}
          />
        </View>
        <Text style={[styles.note, { color: c.ink3 }]}>
          Alert history stops the same marker being announced twice in 24 hours. Clearing it lets
          everything alert again — useful when you re-drive the same road.
        </Text>
      </Section>

      <Section title="Permissions">
        <Row label="Location while using" detail={perms.foreground ? 'Granted' : 'Not granted'} />
        <Row
          label="Location in background"
          detail={
            !perms.backgroundSupported ? 'Not available in Expo Go'
              : perms.background ? 'Granted' : 'Not granted'
          }
        />
        {(!perms.foreground || (!perms.background && perms.backgroundSupported)) && (
          <View style={styles.buttons}>
            <Button
              label="Review permissions"
              variant="secondary"
              onPress={() => router.push('/onboarding')}
              style={styles.flex}
            />
          </View>
        )}
      </Section>

      <Text style={[styles.footer, { color: c.ink3 }]}>
        Marker data © OpenStreetMap contributors, ODbL. Map tiles from OpenStreetMap, Esri, and
        OpenTopoMap.
      </Text>
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: c.ink3 }]}>{title}</Text>
      <View style={[styles.sectionBody, { backgroundColor: c.surf, borderColor: c.border }]}>
        {children}
      </View>
    </View>
  );
}

function Row({
  label,
  detail,
  onPress,
}: {
  label: string;
  detail?: string;
  onPress?: () => void;
}) {
  const c = useColors();
  const content = (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color: c.ink }]}>{label}</Text>
        {detail && (
          <Text style={[styles.rowDetail, { color: c.ink2 }]} numberOfLines={2}>
            {detail}
          </Text>
        )}
      </View>
      {onPress && <Text style={[styles.chevron, { color: c.gold }]}>›</Text>}
    </View>
  );

  if (!onPress) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      {content}
    </Pressable>
  );
}

function ToggleRow({
  label,
  detail,
  value,
  onValueChange,
  disabled,
}: {
  label: string;
  detail?: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const c = useColors();
  return (
    <View style={[styles.row, disabled && { opacity: 0.55 }]}>
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color: c.ink }]}>{label}</Text>
        {detail && (
          <Text style={[styles.rowDetail, { color: c.ink2 }]} numberOfLines={3}>
            {detail}
          </Text>
        )}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ true: c.gold, false: c.ink3 }}
        thumbColor={c.surf2}
        accessibilityLabel={label}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: SPACE.lg, gap: SPACE.xl },
  header: { paddingHorizontal: SPACE.sm, gap: SPACE.xs },
  eyebrow: SMALL_CAPS,
  title: { fontFamily: FONTS.displayMedium, fontSize: TYPE.markerNameLg },
  section: { gap: SPACE.sm },
  sectionTitle: { ...SMALL_CAPS, paddingHorizontal: SPACE.sm },
  sectionBody: { borderRadius: RADIUS.md, borderWidth: 1, padding: SPACE.lg, gap: SPACE.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE.lg },
  rowText: { flex: 1, gap: 3 },
  rowLabel: { fontFamily: FONTS.bodyMedium, fontSize: TYPE.body },
  rowDetail: { fontFamily: FONTS.body, fontSize: TYPE.bodySm - 1, lineHeight: 17 },
  chevron: { fontSize: 22, fontFamily: FONTS.body },
  buttons: { flexDirection: 'row', gap: SPACE.sm },
  flex: { flex: 1 },
  note: { fontFamily: FONTS.body, fontSize: TYPE.smallCaps + 1, lineHeight: 16 },
  footer: {
    fontFamily: FONTS.body,
    fontSize: TYPE.smallCaps,
    lineHeight: 15,
    textAlign: 'center',
    paddingHorizontal: SPACE.lg,
  },
});
