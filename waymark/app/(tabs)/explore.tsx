import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  CATEGORIES, CONFLICTS, DECADES, SUBFILTERS, type Category,
} from '@/constants/categories';
import { FONTS, RADIUS, SMALL_CAPS, SPACE, TYPE } from '@/constants/design';
import { STATE_NAMES } from '@/constants/stateColors';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { DistancePill, formatDistance } from '@/components/ui/DistancePill';
import { MarkerPin } from '@/components/map/MarkerPin';
import { SignGraphic } from '@/components/ui/SignGraphic';
import { useColors } from '@/hooks/useTheme';
import { useNearbyMarkers } from '@/hooks/useNearbyMarkers';
import {
  METERS_PER_MILE,
  searchMarkers,
  type MarkerWithDistance,
  type SearchFilters,
} from '@/services/database';
import { moreInfoUrl, navigateWithChoice, openSourceUrl } from '@/services/navigation';
import * as tts from '@/services/tts';

type Sort = 'distance' | 'name' | 'year-old' | 'year-new';

const SORTS: Array<{ id: Sort; label: string }> = [
  { id: 'distance', label: 'Distance' },
  { id: 'name', label: 'A–Z' },
  { id: 'year-old', label: 'Oldest' },
  { id: 'year-new', label: 'Newest' },
];

/**
 * Search radius options.
 *
 * Independent of the driving alert distance in Settings — browsing for
 * somewhere to visit and being warned about a sign at 60 mph are different
 * questions. Defaults to 25 miles.
 */
const RADIUS_STEPS = [1, 5, 10, 25, 50, 100, 200, 300];
const DEFAULT_RADIUS_INDEX = 3;

const PAGE_SIZE = 40;

/** Screen 2 — search and browse, off the map. */
export default function ExploreScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { position } = useNearbyMarkers();

  const [query, setQuery] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<string[]>([]);
  const [decades, setDecades] = useState<string[]>([]);
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [states, setStates] = useState<string[]>([]);
  const [sort, setSort] = useState<Sort>('distance');
  const [radiusIndex, setRadiusIndex] = useState(DEFAULT_RADIUS_INDEX);

  const [results, setResults] = useState<MarkerWithDistance[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const origin = position
    ? { lat: position.coords.latitude, lon: position.coords.longitude }
    : undefined;
  const radiusMiles = RADIUS_STEPS[radiusIndex];
  const maxDistanceMeters = origin ? radiusMiles * METERS_PER_MILE : undefined;

  // Only the sub-filters belonging to a selected category make sense to show.
  const availableSubfilters = useMemo(
    () => categories.flatMap((cat) => SUBFILTERS[cat] ?? []),
    [categories],
  );

  const filters: SearchFilters = useMemo(
    () => ({
      categories,
      subcategories: subcategories.filter((sub) => availableSubfilters.includes(sub)),
      decades,
      conflicts,
      states,
    }),
    [categories, subcategories, decades, conflicts, states, availableSubfilters],
  );

  const requestId = useRef(0);

  const run = useCallback(
    async (offset: number) => {
      const token = ++requestId.current;
      if (offset === 0) setLoading(true);
      else setLoadingMore(true);
      try {
        const res = await searchMarkers({
          query, filters, sort, origin, maxDistanceMeters,
          limit: PAGE_SIZE, offset,
        });
        // A slower earlier search must not overwrite a newer one.
        if (token !== requestId.current) return;
        setResults((prev) => (offset === 0 ? res.markers : [...prev, ...res.markers]));
        setHasMore(res.hasMore);
      } catch {
        if (token === requestId.current && offset === 0) setResults([]);
      } finally {
        if (token === requestId.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, filters, sort, origin?.lat, origin?.lon, maxDistanceMeters],
  );

  useEffect(() => {
    const t = setTimeout(() => void run(0), query ? 260 : 0);
    return () => clearTimeout(t);
  }, [run, query]);

  const toggle = <T extends string>(
    value: T,
    list: T[],
    set: (next: T[]) => void,
  ) => set(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

  const clearAll = () => {
    setCategories([]); setSubcategories([]); setDecades([]); setConflicts([]); setStates([]);
  };
  const filterCount =
    categories.length + subcategories.length + decades.length + conflicts.length + states.length;

  const nearbyStates = useMemo(() => {
    const seen: string[] = [];
    for (const r of results) {
      if (r.state && !seen.includes(r.state)) seen.push(r.state);
      if (seen.length >= 5) break;
    }
    return seen;
  }, [results]);

  return (
    <View style={[styles.screen, { backgroundColor: c.bg, paddingTop: insets.top + SPACE.lg }]}>
      <View style={styles.header}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search markers, people, places"
          placeholderTextColor={c.ink3}
          returnKeyType="search"
          style={[styles.input, { backgroundColor: c.surf, borderColor: c.border, color: c.ink }]}
          accessibilityLabel="Search markers"
        />

        <FilterRow label="Type">
          {CATEGORIES.map((cat) => (
            <Chip
              key={cat}
              label={cat}
              selected={categories.includes(cat)}
              onPress={() => toggle(cat, categories, setCategories)}
            />
          ))}
        </FilterRow>

        {availableSubfilters.length > 0 && (
          <FilterRow label={categories.join(' + ')}>
            {availableSubfilters.map((sub) => (
              <Chip
                key={sub}
                label={sub}
                selected={subcategories.includes(sub)}
                onPress={() => toggle(sub, subcategories, setSubcategories)}
              />
            ))}
          </FilterRow>
        )}

        <FilterRow label="Period">
          {DECADES.map((d) => (
            <Chip key={d} label={d} selected={decades.includes(d)} onPress={() => toggle(d, decades, setDecades)} />
          ))}
        </FilterRow>

        <FilterRow label="Conflict">
          {CONFLICTS.map((w) => (
            <Chip key={w} label={w} selected={conflicts.includes(w)} onPress={() => toggle(w, conflicts, setConflicts)} />
          ))}
        </FilterRow>

        {nearbyStates.length > 0 && (
          <FilterRow label="State">
            {nearbyStates.map((st) => (
              <Chip
                key={st}
                label={STATE_NAMES[st] ?? st}
                selected={states.includes(st)}
                onPress={() => toggle(st, states, setStates)}
              />
            ))}
          </FilterRow>
        )}

        {/* Distance is a real bound on results, not a hint. */}
        {origin && (
          <View style={styles.radiusRow}>
            <Text style={[styles.radiusLabel, { color: c.ink3 }]}>Within</Text>
            <View style={styles.radiusSteps}>
              {RADIUS_STEPS.map((miles, i) => (
                <Pressable
                  key={miles}
                  onPress={() => setRadiusIndex(i)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: i === radiusIndex }}
                  accessibilityLabel={`Within ${miles} miles`}
                  style={[
                    styles.radiusStep,
                    i === radiusIndex && { backgroundColor: c.goldDim, borderColor: c.borderG },
                  ]}
                >
                  <Text style={[styles.radiusText, { color: i === radiusIndex ? c.gold : c.ink3 }]}>
                    {miles}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={[styles.radiusLabel, { color: c.ink3 }]}>mi</Text>
          </View>
        )}

        <View style={styles.metaRow}>
          <Text style={[styles.count, { color: c.ink2 }]} numberOfLines={1}>
            {loading
              ? 'Searching…'
              : `${results.length}${hasMore ? '+' : ''} marker${results.length === 1 ? '' : 's'}` +
                (origin ? ` within ${radiusMiles} mi` : '')}
          </Text>
          {filterCount > 0 && (
            <Pressable onPress={clearAll} hitSlop={8} accessibilityRole="button">
              <Text style={[styles.clear, { color: c.gold }]}>Clear {filterCount}</Text>
            </Pressable>
          )}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sorts}>
          {SORTS.map((s) => (
            <Pressable
              key={s.id}
              onPress={() => setSort(s.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: sort === s.id }}
              hitSlop={6}
            >
              <Text style={[styles.sort, { color: sort === s.id ? c.gold : c.ink3 }]}>{s.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {loading && results.length === 0 ? (
        <View style={styles.empty}>
          <ActivityIndicator color={c.gold} />
        </View>
      ) : (
        <FlatList
          data={results}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={10}
          windowSize={7}
          onEndReachedThreshold={0.6}
          onEndReached={() => {
            if (hasMore && !loadingMore && !loading) void run(results.length);
          }}
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footer}>
                <ActivityIndicator color={c.gold} size="small" />
              </View>
            ) : hasMore ? (
              <View style={styles.footer}>
                <Button label="Load more" variant="ghost" compact onPress={() => void run(results.length)} />
              </View>
            ) : null
          }
          ListEmptyComponent={
            <Text style={[styles.emptyText, { color: c.ink3 }]}>
              {query
                ? `Nothing matches “${query}” within ${radiusMiles} miles.`
                : `No markers within ${radiusMiles} miles. Widen the distance or clear filters.`}
            </Text>
          }
          renderItem={({ item }) => (
            <ResultCard
              marker={item}
              showDistance={!!origin}
              expanded={expandedId === item.id}
              onToggle={() => setExpandedId(expandedId === item.id ? null : item.id)}
            />
          )}
        />
      )}
    </View>
  );
}

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.filterRow}>
      <Text style={[styles.filterLabel, { color: c.ink3 }]} numberOfLines={1}>
        {label}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </View>
  );
}

/**
 * A result that opens in place.
 *
 * v1 showed only a name here and sent everything else out to a web search.
 * The inscription and photo are already on the phone, so the summary belongs
 * inline; leaving the app should be a choice, not the only way to read a sign.
 */
function ResultCard({
  marker,
  showDistance,
  expanded,
  onToggle,
}: {
  marker: MarkerWithDistance;
  showDistance: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const c = useColors();
  const [speaking, setSpeaking] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => tts.subscribe((s) => setSpeaking(s.currentKey === marker.id)), [marker.id]);

  const info = moreInfoUrl(marker);

  return (
    <View style={[styles.card, { backgroundColor: c.surf, borderColor: expanded ? c.borderG : c.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={marker.name}
        accessibilityState={{ expanded }}
        onPress={onToggle}
        style={styles.cardHead}
      >
        <View style={styles.cardPin}>
          <MarkerPin state={marker.state} />
        </View>
        <View style={styles.cardBody}>
          <Text style={[styles.cardName, { color: c.ink }]} numberOfLines={2}>
            {marker.name}
          </Text>
          <View style={styles.cardMeta}>
            {marker.state && <Badge label={marker.state} variant="state" state={marker.state} />}
            {marker.conflict && <Badge label={marker.conflict} variant="era" />}
            {!marker.conflict && marker.decade && <Badge label={marker.decade} variant="era" />}
            {showDistance && Number.isFinite(marker.distance_m) && (
              <DistancePill meters={marker.distance_m} />
            )}
          </View>
        </View>
        <Text style={[styles.chevron, { color: c.ink3 }]}>{expanded ? '⌃' : '⌄'}</Text>
      </Pressable>

      {expanded && (
        <View style={[styles.expanded, { borderTopColor: c.border }]}>
          {marker.image_url && !photoFailed ? (
            <Image
              source={{ uri: marker.image_url }}
              style={styles.photo}
              resizeMode="cover"
              onError={() => setPhotoFailed(true)}
              accessibilityLabel={`Photograph of ${marker.name}`}
            />
          ) : (
            <View style={styles.signWrap}>
              <SignGraphic
                name={marker.name}
                inscription={marker.description}
                state={marker.state}
                erectedBy={marker.erected_by}
                erectedYear={marker.erected_year}
              />
            </View>
          )}

          {marker.description && (
            <Text style={[styles.inscription, { color: c.ink2 }]}>{marker.description}</Text>
          )}

          <View style={styles.cardActions}>
            <Button
              label={speaking ? 'Stop' : 'Listen'}
              variant={speaking ? 'secondary' : 'primary'}
              compact
              style={styles.flex}
              onPress={() => {
                if (speaking) tts.stopAll();
                else {
                  tts.stopAll();
                  tts.enqueue({ key: marker.id, text: tts.markerSpeechText(marker) });
                }
              }}
            />
            <Button
              label="Detail"
              variant="secondary"
              compact
              style={styles.flex}
              onPress={() => router.push(`/marker/${encodeURIComponent(marker.id)}`)}
            />
          </View>
          <View style={styles.cardActions}>
            <Button
              label={info.label}
              variant="ghost"
              compact
              style={styles.flex}
              onPress={() => void openSourceUrl(info.url, c.gold, c.bg)}
            />
            <Button
              label="Directions"
              variant="ghost"
              compact
              style={styles.flex}
              onPress={() => navigateWithChoice(marker.lat, marker.lon, marker.name)}
            />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: SPACE.lg, gap: SPACE.sm },
  input: {
    minHeight: 46,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: SPACE.lg,
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
  },
  filterRow: { gap: 3 },
  filterLabel: { ...SMALL_CAPS },
  chips: { flexDirection: 'row', gap: SPACE.sm, paddingRight: SPACE.lg },
  radiusRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  radiusLabel: { ...SMALL_CAPS },
  radiusSteps: { flexDirection: 'row', flex: 1, gap: 3 },
  radiusStep: {
    flex: 1,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
  },
  radiusText: { fontFamily: FONTS.bodySemiBold, fontSize: TYPE.smallCaps + 1 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACE.md },
  count: { ...SMALL_CAPS, flexShrink: 1 },
  clear: { fontFamily: FONTS.bodySemiBold, fontSize: TYPE.smallCaps, letterSpacing: 0.4, textTransform: 'uppercase' },
  sorts: { flexDirection: 'row', gap: SPACE.lg, paddingRight: SPACE.lg },
  sort: { fontFamily: FONTS.bodyMedium, fontSize: TYPE.smallCaps + 1, letterSpacing: 0.3 },
  list: { padding: SPACE.lg, gap: SPACE.sm, paddingBottom: SPACE.xxl },
  card: { borderRadius: RADIUS.md, borderWidth: 1, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: SPACE.lg, padding: SPACE.lg },
  cardPin: { width: 24, alignItems: 'center' },
  cardBody: { flex: 1, gap: SPACE.sm },
  cardName: { fontFamily: FONTS.displayMedium, fontSize: 18, lineHeight: 23 },
  cardMeta: { flexDirection: 'row', gap: SPACE.sm, alignItems: 'center', flexWrap: 'wrap' },
  chevron: { fontSize: 15, fontFamily: FONTS.body, width: 14, textAlign: 'center' },
  expanded: { borderTopWidth: 1, padding: SPACE.lg, gap: SPACE.md },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: RADIUS.sm },
  signWrap: { paddingHorizontal: SPACE.xl },
  inscription: { fontFamily: FONTS.body, fontSize: TYPE.bodySm, lineHeight: 20 },
  cardActions: { flexDirection: 'row', gap: SPACE.sm },
  flex: { flex: 1 },
  footer: { paddingVertical: SPACE.lg, alignItems: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: {
    fontFamily: FONTS.body,
    fontSize: TYPE.bodySm,
    textAlign: 'center',
    paddingVertical: SPACE.xxl,
    paddingHorizontal: SPACE.lg,
    lineHeight: 20,
  },
});
