import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ALL_FILTERS } from '@/constants/categories';
import { FONTS, RADIUS, SMALL_CAPS, SPACE, TYPE } from '@/constants/design';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Segmented } from '@/components/ui/Segmented';
import { useColors } from '@/hooks/useTheme';
import { notificationsUnavailableReason } from '@/services/notifications';
import { useAlertSettings } from '@/hooks/useAlertSettings';
import {
  addExclusionZone,
  getExclusionZones,
  removeExclusionZone,
  type ExclusionZone,
} from '@/services/database';

/** Highway driving needs more warning than v1's 0.5–2 mi allowed. */
const DRIVING_PRESETS = [
  { id: '0.25', label: '0.25 mi' },
  { id: '0.5', label: '0.5 mi' },
  { id: '1', label: '1 mi' },
  { id: '2', label: '2 mi' },
  { id: '5', label: '5 mi' },
  { id: '10', label: '10 mi' },
];

/** Anything beyond this is almost certainly a typo, not an intent. */
const MAX_CUSTOM_MILES = 50;

const WALKING_OPTIONS = [
  { id: '500', label: '500 ft' },
  { id: '1320', label: '0.25 mi' },
  { id: '2640', label: '0.5 mi' },
];

type ZoneTab = 'zip' | 'city' | 'polygon';

/** Screen 6 — Alert Settings. */
export default function AlertSettingsScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const {
    settings, update, enabledCategories, toggleCategory, notificationsEnabled, soundEnabled,
  } = useAlertSettings();

  const pushBlocked = notificationsUnavailableReason();

  const isPresetDriving = DRIVING_PRESETS.some((o) => o.id === settings.alert_distance_driving);
  const [customMiles, setCustomMiles] = useState('');

  const commitCustomMiles = useCallback(() => {
    const miles = Number(customMiles.trim());
    if (!Number.isFinite(miles) || miles <= 0) {
      setCustomMiles('');
      return;
    }
    const clamped = Math.min(miles, MAX_CUSTOM_MILES);
    // Store a clean number so the chips can recognise it as a preset again.
    void update('alert_distance_driving', String(Number(clamped.toFixed(2))));
    setCustomMiles('');
  }, [customMiles, update]);

  const [zones, setZones] = useState<ExclusionZone[]>([]);
  const [tab, setTab] = useState<ZoneTab>('zip');
  const [input, setInput] = useState('');

  useFocusEffect(
    useCallback(() => {
      void (async () => setZones(await getExclusionZones()))();
    }, []),
  );

  const addZone = useCallback(async () => {
    const value = input.trim();
    if (!value) return;
    const label = tab === 'zip' ? `Zip ${value}` : value;
    await addExclusionZone(tab, value, label);
    setZones(await getExclusionZones());
    setInput('');
  }, [input, tab]);

  const dropZone = useCallback(async (id: number) => {
    await removeExclusionZone(id);
    setZones(await getExclusionZones());
  }, []);

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + SPACE.lg, paddingBottom: SPACE.xxl },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
          <Text style={[styles.back, { color: c.gold }]}>‹ Settings</Text>
        </Pressable>
        <Text style={[styles.title, { color: c.ink }]}>Alert Settings</Text>
      </View>

      <Section title="Notifications">
        <View style={styles.row}>
          <Text style={[styles.rowLabel, { color: c.ink }]}>Push notifications</Text>
          <Switch
            value={notificationsEnabled}
            onValueChange={(v) => void update('notifications_enabled', String(v))}
            trackColor={{ true: c.gold, false: c.ink3 }}
            thumbColor={c.surf2}
            accessibilityLabel="Push notifications"
          />
        </View>
        {pushBlocked && (
          <Text style={[styles.note, { color: c.ink2 }]}>
            Your preference is saved, but this build can’t deliver notifications.{' '}
            {pushBlocked} On-screen alerts still work while Waymark is open.
          </Text>
        )}
        <View style={styles.row}>
          <Text style={[styles.rowLabel, { color: c.ink }]}>Sound</Text>
          <Switch
            value={soundEnabled}
            onValueChange={(v) => void update('sound_enabled', String(v))}
            trackColor={{ true: c.gold, false: c.ink3 }}
            thumbColor={c.surf2}
            accessibilityLabel="Notification sound"
          />
        </View>
      </Section>

      <Section title="Alert distance">
        <Text style={[styles.subLabel, { color: c.ink3 }]}>Driving</Text>
        <View style={styles.chips}>
          {DRIVING_PRESETS.map((opt) => (
            <Chip
              key={opt.id}
              label={opt.label}
              selected={settings.alert_distance_driving === opt.id}
              onPress={() => {
                setCustomMiles('');
                void update('alert_distance_driving', opt.id);
              }}
            />
          ))}
        </View>
        <View style={styles.addRow}>
          <TextInput
            value={customMiles}
            onChangeText={setCustomMiles}
            onBlur={commitCustomMiles}
            onSubmitEditing={commitCustomMiles}
            placeholder={
              isPresetDriving ? 'Custom miles' : `Custom · ${settings.alert_distance_driving} mi`
            }
            placeholderTextColor={c.ink3}
            keyboardType="decimal-pad"
            returnKeyType="done"
            style={[styles.input, { backgroundColor: c.bg2, borderColor: c.border, color: c.ink }]}
            accessibilityLabel="Custom driving alert distance in miles"
          />
          <Button label="Set" variant="secondary" compact onPress={commitCustomMiles} />
        </View>
        <Text style={[styles.subLabel, { color: c.ink3 }]}>Walking / Biking</Text>
        <Segmented
          options={WALKING_OPTIONS}
          value={settings.alert_distance_walking}
          onChange={(v) => void update('alert_distance_walking', v)}
        />
        <Text style={[styles.note, { color: c.ink3 }]}>
          At 60 mph, one mile is about a minute of warning — enough to hear the marker read out
          before you reach it.
        </Text>
      </Section>

      <Section title="Categories">
        <View style={styles.chips}>
          {ALL_FILTERS.map((f) => (
            <Chip
              key={f}
              label={f}
              selected={enabledCategories.includes(f)}
              onPress={() => void toggleCategory(f)}
            />
          ))}
        </View>
        <Text style={[styles.note, { color: c.ink3 }]}>
          Markers that couldn’t be categorised still alert — most OpenStreetMap entries carry no
          category at all, and hiding them would hide most of the map.
        </Text>
      </Section>

      <Section title="Exclusion zones">
        <Text style={[styles.note, { color: c.ink3 }]}>
          Places you already know. Waymark stays quiet inside these.
        </Text>

        <View style={[styles.tabs, { borderColor: c.border }]}>
          {(
            [
              { id: 'zip', label: 'Zip Code' },
              { id: 'city', label: 'City' },
              { id: 'polygon', label: 'Draw on Map' },
            ] as Array<{ id: ZoneTab; label: string }>
          ).map((t) => (
            <Pressable
              key={t.id}
              onPress={() => setTab(t.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: tab === t.id }}
              style={[styles.tab, tab === t.id && { backgroundColor: c.goldDim, borderColor: c.borderG }]}
            >
              <Text
                style={[
                  styles.tabLabel,
                  { color: tab === t.id ? c.gold : c.ink2 },
                ]}
                numberOfLines={1}
              >
                {t.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {tab === 'polygon' ? (
          <Text style={[styles.note, { color: c.ink2 }]}>
            Drawing a zone on the map isn’t in this version. Zip code and city zones cover the same
            need — Waymark checks which zip or city you’re in and stays quiet there.
          </Text>
        ) : (
          <View style={styles.addRow}>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder={tab === 'zip' ? '19380' : 'West Chester'}
              placeholderTextColor={c.ink3}
              keyboardType={tab === 'zip' ? 'number-pad' : 'default'}
              onSubmitEditing={() => void addZone()}
              returnKeyType="done"
              style={[styles.input, { backgroundColor: c.bg2, borderColor: c.border, color: c.ink }]}
              accessibilityLabel={tab === 'zip' ? 'Zip code' : 'City name'}
            />
            <Button label="Add" variant="secondary" compact onPress={() => void addZone()} />
          </View>
        )}

        {zones.length > 0 && (
          <View style={styles.chips}>
            {zones.map((z) => (
              <Chip
                key={z.id}
                label={z.label ?? z.value}
                selected
                onDismiss={() => void dropZone(z.id)}
              />
            ))}
          </View>
        )}
      </Section>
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

const styles = StyleSheet.create({
  content: { paddingHorizontal: SPACE.lg, gap: SPACE.xl },
  header: { paddingHorizontal: SPACE.sm, gap: SPACE.sm },
  back: { fontFamily: FONTS.bodyMedium, fontSize: TYPE.body },
  title: { fontFamily: FONTS.displayMedium, fontSize: TYPE.markerNameLg },
  section: { gap: SPACE.sm },
  sectionTitle: { ...SMALL_CAPS, paddingHorizontal: SPACE.sm },
  sectionBody: { borderRadius: RADIUS.md, borderWidth: 1, padding: SPACE.lg, gap: SPACE.md },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACE.lg },
  rowLabel: { fontFamily: FONTS.bodyMedium, fontSize: TYPE.body },
  subLabel: { ...SMALL_CAPS, marginTop: SPACE.xs },
  note: { fontFamily: FONTS.body, fontSize: TYPE.smallCaps + 1, lineHeight: 17 },
  dimmed: { opacity: 0.55 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  tabs: { flexDirection: 'row', gap: SPACE.xs, borderRadius: RADIUS.md, padding: 3, borderWidth: 1 },
  tab: {
    flex: 1,
    minHeight: 36,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACE.xs,
  },
  tabLabel: { fontFamily: FONTS.bodyMedium, fontSize: TYPE.button, letterSpacing: 0.2 },
  addRow: { flexDirection: 'row', gap: SPACE.sm, alignItems: 'center' },
  input: {
    flex: 1,
    minHeight: 44,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: SPACE.lg,
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
  },
});
