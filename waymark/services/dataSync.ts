import {
  deriveCategory,
  deriveConflict,
  deriveDecade,
  deriveEra,
  deriveErectedYear,
  deriveSubcategory,
  deriveSubjectYear,
} from '@/constants/categories';
import { STATE_NAMES, signColorFor } from '@/constants/stateColors';
import { US_DOWNLOAD_TILES, stateFromCoords, type Bounds } from '@/constants/stateBounds';
import { getDb, getMarkerCount, haversineMeters, setSetting } from '@/services/database';
import { STATE_OPEN_DATA_SOURCES } from '@/services/stateData';

/**
 * Overpass mirrors, tried in order. All are free and keyless; the main instance
 * rate-limits under load, so we fall through rather than fail the import.
 */
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

/** Two records are the same physical marker within this radius (spec: 50 m). */
export const DEDUPE_RADIUS_M = 50;

/** Grid cell edge for the dedupe spatial hash — comfortably larger than 50 m. */
const CELL_DEG = 0.001; // ≈ 111 m of latitude

const TILE_TIMEOUT_MS = 90_000;
const WEEKLY_MS = 7 * 24 * 60 * 60 * 1000;

export type SyncProgress = {
  phase: 'starting' | 'downloading' | 'importing' | 'done' | 'error';
  /** 0–1 across the whole import. */
  fraction: number;
  /** Human-readable status for the progress screen. */
  message: string;
  tilesDone: number;
  tilesTotal: number;
  markersImported: number;
  /** Same OSM node returned by two overlapping tiles. */
  duplicatesMerged: number;
  /** Tiles that failed after all retries; the import continues without them. */
  failedTiles: string[];
  /** Photographs attached from Wikimedia Commons via Wikidata. */
  photosAdded: number;
  /** Markers given an exact HMDB deep link. */
  hmdbLinked: number;
};

export type OverpassNode = {
  type: string;
  id: number;
  lat: number;
  lon: number;
  tags?: Record<string, string>;
};

/** The normalized shape every source (OSM or state DB) is mapped into. */
export type NormalizedMarker = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  description: string | null;
  state: string | null;
  era: string | null;
  category: string | null;
  erected_by: string | null;
  erected_year: number | null;
  source_url: string | null;
  image_url: string | null;
  /** Attribution line for image_url — required by Commons licensing. */
  image_credit: string | null;
  /** HMDB marker number, when known. Powers the "More Info" deep link. */
  hmdb_id: string | null;
  wikidata_id: string | null;
  /** Which source the inscription text came from; surfaced in the UI. */
  inscription_source: InscriptionSource | null;
  /** 1 when the title was derived from the text because OSM had no name. */
  name_synthesized: number;
  decade: string | null;
  conflict: string | null;
  subcategory: string | null;
  subject_year: number | null;
  sign_color: string;
};

function buildQuery([south, west, north, east]: Bounds): string {
  const bbox = `${south},${west},${north},${east}`;
  return `[out:json][timeout:80];
(
  node["historic"="memorial"](${bbox});
  node["historic"="monument"](${bbox});
  node["historic"="marker"](${bbox});
  node["tourism"="attraction"]["historic"](${bbox});
);
out body;`;
}

async function fetchTile(bounds: Bounds, signal?: AbortSignal): Promise<OverpassNode[]> {
  const body = `data=${encodeURIComponent(buildQuery(bounds))}`;
  let lastError: unknown;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), TILE_TIMEOUT_MS);
    const onAbort = () => timeout.abort();
    signal?.addEventListener('abort', onAbort);

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          // Overpass asks clients to identify themselves.
          'User-Agent': 'Waymark/1.0 (historical marker app)',
        },
        body,
        signal: timeout.signal,
      });
      if (!res.ok) throw new Error(`${endpoint} returned ${res.status}`);
      const json = (await res.json()) as { elements?: OverpassNode[] };
      return (json.elements ?? []).filter(
        (e) => e.type === 'node' && Number.isFinite(e.lat) && Number.isFinite(e.lon),
      );
    } catch (err) {
      lastError = err;
      if (signal?.aborted) throw new Error('Import cancelled');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('All Overpass mirrors failed');
}

/**
 * Reassembles an inscription that OSM has split across numbered tags.
 *
 * Long marker texts are stored as `inscription`, `inscription_1`,
 * `inscription_2`… Reading only the first one truncates the text mid-sentence —
 * v1 showed the Presston plaque as "…The evictions led to ...", which reads as
 * broken or invented rather than merely incomplete. Same convention applies to
 * `description`.
 */
export function joinNumberedTags(tags: Record<string, string>, base: string): string | null {
  const parts: string[] = [];
  const first = tags[base]?.trim();
  if (first) parts.push(first);

  // Walk the numbered continuations in order until one is missing.
  for (let i = 1; i < 20; i++) {
    const next = tags[`${base}_${i}`]?.trim();
    if (!next) break;
    parts.push(next);
  }
  if (parts.length === 0) return null;

  return parts
    .join(' ')
    // The split point often leaves a dangling ellipsis on both sides of the seam.
    .replace(/\s*\.\.\.\s*/g, ' ')
    .replace(/\s*…\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Builds a display title for a marker OSM never named.
 *
 * v1 discarded every unnamed node, which silently threw away real markers —
 * roughly a third of the historic nodes in a state, some carrying full
 * inscriptions. The Pressed Steel Car Company plaque at Presston was one of
 * them, which is what made the app look like it had invented the text on the
 * *named* plaque beside it.
 */
export function synthesizeName(tags: Record<string, string>, text: string | null): string | null {
  const explicit = (tags.name ?? tags['name:en'] ?? tags.inscription_title ?? '').trim();
  if (explicit) return explicit;
  if (!text) return null;

  const titleCase = (v: string) =>
    v.replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());

  // Cast plaques overwhelmingly open with their subject set in capitals —
  // "PRESSTON Pressed Steel Car Company provided…". That leading run of
  // all-caps words is the sign's own title, so take exactly that and stop at
  // the first ordinary word.
  const words = text.split(/\s+/, 10);
  const heading: string[] = [];
  for (const word of words) {
    const bare = word.replace(/[^A-Za-z0-9'’.\-]/g, '');
    const isAllCaps = bare.length >= 2 && /[A-Z]/.test(bare) && bare === bare.toUpperCase();
    if (!isAllCaps) break;
    heading.push(bare.replace(/[.,:;]$/, ''));
    if (heading.length >= 6) break;
  }
  if (heading.length > 0) {
    const joined = heading.join(' ');
    // A whole sentence in caps is body text, not a heading.
    if (joined.length >= 3 && joined.length <= 60 && heading.length < words.length) {
      return titleCase(joined);
    }
  }

  // Otherwise the first line or first sentence, when either is short enough to
  // read as a title rather than as prose.
  for (const candidate of [text.split('\n')[0], text.split(/(?<=[.!?])\s/)[0]]) {
    const c = candidate?.trim().replace(/[.,:;]$/, '') ?? '';
    if (c.length >= 3 && c.length <= 60) {
      return c === c.toUpperCase() ? titleCase(c) : c;
    }
  }

  // Last resort: a clipped opening, marked as clipped so it never reads as a
  // real title the sign actually carries.
  const clipped = text.slice(0, 52).replace(/\s+\S*$/, '').trim();
  return clipped.length >= 3 ? `${clipped}…` : null;
}

/** Pulls the HMDB marker number out of any hmdb.org URL OSM happens to carry. */
export function hmdbIdFromUrl(url: string | undefined): string | null {
  if (!url) return null;
  const m = url.match(/hmdb\.org\/(?:m\.asp\?m=|marker\/)(\d+)/i) ?? url.match(/hmdb\.org\/.*?[?&]m=(\d+)/i);
  return m ? m[1] : null;
}

/** Where a marker's inscription text came from. Shown to the user. */
export type InscriptionSource = 'osm' | 'hmdb' | 'wikidata' | 'state';

/** Maps one OSM node onto the app's schema, deriving what OSM doesn't carry. */
export function normalizeOsmNode(node: OverpassNode): NormalizedMarker | null {
  const tags = node.tags ?? {};

  const inscription = joinNumberedTags(tags, 'inscription');
  const description = inscription ?? joinNumberedTags(tags, 'description');

  const name = synthesizeName(tags, description);
  // A node with neither a name nor any text is an unlabelled dot: nothing to
  // show, nothing to read aloud. Everything else is worth keeping.
  if (!name) return null;

  const classifyText = `${name} ${description ?? ''}`;

  const state =
    normalizeStateTag(tags['addr:state'] ?? tags['is_in:state'] ?? tags['ref:state']) ??
    stateFromCoords(node.lat, node.lon);

  const erectedYearTag = tags.start_date ?? tags['inscription:date'] ?? '';
  const erected_year =
    parseYear(erectedYearTag) ?? deriveErectedYear(description ?? '') ?? null;

  const website = (tags.website ?? tags['contact:website'] ?? tags.url ?? '').trim() || null;

  // OSM occasionally carries a direct Commons filename, which resolves to a
  // real photo without any further lookup.
  const commons = (tags.wikimedia_commons ?? '').trim();
  const rawImage = (tags.image ?? '').trim();
  const image_url = commons.startsWith('File:')
    ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(commons.slice(5))}?width=800`
    // Android blocks cleartext http, so an http image tag would just fail silently.
    : rawImage ? rawImage.replace(/^http:\/\//i, 'https://') : null;

  const category = deriveCategory(classifyText);

  return {
    id: `osm_${node.id}`,
    name,
    lat: node.lat,
    lon: node.lon,
    description,
    state,
    era: deriveEra(classifyText),
    category,
    decade: deriveDecade(classifyText, erected_year),
    conflict: deriveConflict(classifyText),
    subcategory: deriveSubcategory(category, classifyText),
    subject_year: deriveSubjectYear(classifyText),
    erected_by: (tags.operator ?? tags['operator:short'] ?? '').trim() || null,
    erected_year,
    source_url: website,
    image_url,
    image_credit: commons ? 'Wikimedia Commons' : null,
    hmdb_id: hmdbIdFromUrl(website ?? undefined),
    wikidata_id: (tags.wikidata ?? '').trim() || null,
    inscription_source: description ? 'osm' : null,
    name_synthesized: tags.name || tags['name:en'] ? 0 : 1,
    sign_color: signColorFor(state),
  };
}

function parseYear(raw: string): number | null {
  const m = raw.match(/\b(1[5-9]\d{2}|20[0-2]\d)\b/);
  if (!m) return null;
  return parseInt(m[1], 10);
}

function normalizeStateTag(raw?: string): string | null {
  if (!raw) return null;
  const t = raw.trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(t)) return t;
  for (const [abbr, full] of Object.entries(STATE_NAMES)) {
    if (full.toUpperCase() === t) return abbr;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Dedupe                                                              */
/* ------------------------------------------------------------------ */

function cellKey(lat: number, lon: number): string {
  return `${Math.floor(lat / CELL_DEG)}:${Math.floor(lon / CELL_DEG)}`;
}

/**
 * Normalizes a marker name for comparison: lowercased, punctuation stripped,
 * and the words that appear on nearly every marker removed so they can't
 * manufacture a false match.
 */
function nameTokens(name: string): Set<string> {
  const STOP = new Set([
    'the', 'of', 'and', 'a', 'an', 'at', 'in', 'on', 'to', 'for',
    'memorial', 'monument', 'marker', 'historical', 'historic', 'site', 'plaque',
  ]);
  return new Set(
    name
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 1 && !STOP.has(t)),
  );
}

/**
 * Whether two records from *different* sources describe the same physical marker.
 *
 * Proximity alone is not enough evidence, and assuming it was cost 31% of the
 * database when measured against real data: memorial groves and battlefields
 * pack dozens of distinct monuments inside 50 m. Gettysburg, Valley Forge and
 * the Pennsylvania Memorial grove — the places this app exists for — are the
 * worst affected. So a match needs the spec's 50 m *and* compatible names.
 */
export function isLikelySameMarker(a: NormalizedMarker, b: NormalizedMarker): boolean {
  if (haversineMeters(a.lat, a.lon, b.lat, b.lon) > DEDUPE_RADIUS_M) return false;

  const an = a.name.trim().toLowerCase();
  const bn = b.name.trim().toLowerCase();
  if (an === bn) return true;
  if (an.includes(bn) || bn.includes(an)) return true;

  const at = nameTokens(a.name);
  const bt = nameTokens(b.name);
  if (at.size === 0 || bt.size === 0) return false;

  let shared = 0;
  for (const t of at) if (bt.has(t)) shared++;
  // Containment rather than Jaccard: a state database's fuller title
  // ("Brandywine Battlefield Park") should still match OSM's terser
  // "Brandywine Battlefield".
  return shared / Math.min(at.size, bt.size) >= 0.6;
}

/**
 * Merges `incoming` into `existing` per the spec's rule: keep the longer
 * description, keep the state source's name when there is one, and fill any
 * field the winner is missing from the loser.
 */
export function mergeMarkers(
  existing: NormalizedMarker,
  incoming: NormalizedMarker,
): NormalizedMarker {
  const incomingIsState = incoming.id.startsWith('state_');
  const existingIsState = existing.id.startsWith('state_');

  const longerDescription =
    (incoming.description?.length ?? 0) > (existing.description?.length ?? 0)
      ? incoming.description
      : existing.description;

  // "Prefer state source for name if available"
  const name = incomingIsState && !existingIsState ? incoming.name
    : existingIsState && !incomingIsState ? existing.name
    : (existing.name.length >= incoming.name.length ? existing.name : incoming.name);

  // The record with the longer description wins identity; the other fills gaps.
  const winner =
    (incoming.description?.length ?? 0) > (existing.description?.length ?? 0)
      ? incoming
      : existing;
  const loser = winner === incoming ? existing : incoming;

  return {
    ...winner,
    name,
    description: longerDescription,
    state: winner.state ?? loser.state,
    era: winner.era ?? loser.era,
    category: winner.category ?? loser.category,
    erected_by: winner.erected_by ?? loser.erected_by,
    erected_year: winner.erected_year ?? loser.erected_year,
    source_url: winner.source_url ?? loser.source_url,
    image_url: winner.image_url ?? loser.image_url,
    image_credit: winner.image_url ? winner.image_credit : loser.image_credit,
    hmdb_id: winner.hmdb_id ?? loser.hmdb_id,
    wikidata_id: winner.wikidata_id ?? loser.wikidata_id,
    // Provenance has to follow the text that actually won, never the loser's.
    inscription_source: longerDescription === winner.description
      ? winner.inscription_source
      : loser.inscription_source,
    decade: winner.decade ?? loser.decade,
    conflict: winner.conflict ?? loser.conflict,
    subcategory: winner.subcategory ?? loser.subcategory,
    subject_year: winner.subject_year ?? loser.subject_year,
    name_synthesized: name === winner.name ? winner.name_synthesized : loser.name_synthesized,
    sign_color: signColorFor(winner.state ?? loser.state),
  };
}

/**
 * Collapses records that are the same OSM node arriving twice.
 *
 * Download tiles overlap at their seams, so the same node can come back in two
 * requests. Identity here is the OSM node id, not proximity — two different
 * nodes 20 m apart are two different markers, however close they sit.
 */
export function dedupeById(records: NormalizedMarker[]): {
  markers: NormalizedMarker[];
  merged: number;
} {
  const byId = new Map<string, NormalizedMarker>();
  let merged = 0;
  for (const rec of records) {
    const existing = byId.get(rec.id);
    if (existing) {
      byId.set(rec.id, mergeMarkers(existing, rec));
      merged++;
    } else {
      byId.set(rec.id, rec);
    }
  }
  return { markers: [...byId.values()], merged };
}

/**
 * Cross-source dedupe over an in-memory batch, using the spatial hash so it
 * stays linear: each record is bucketed into a ~111 m cell and compared only
 * against the nine cells around it. At 50k records the naive pairwise version
 * would be 1.25 billion comparisons; this is a few hundred thousand.
 *
 * Only for mixed-source batches — the OSM import uses `dedupeById`.
 */
export function dedupeAcrossSources(records: NormalizedMarker[]): {
  markers: NormalizedMarker[];
  merged: number;
} {
  const grid = new Map<string, NormalizedMarker[]>();
  let merged = 0;

  for (const rec of records) {
    const ci = Math.floor(rec.lat / CELL_DEG);
    const cj = Math.floor(rec.lon / CELL_DEG);

    let match: { bucket: NormalizedMarker[]; index: number } | null = null;
    outer: for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        const bucket = grid.get(`${ci + di}:${cj + dj}`);
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          if (isLikelySameMarker(rec, bucket[k])) {
            match = { bucket, index: k };
            break outer;
          }
        }
      }
    }

    if (match) {
      match.bucket[match.index] = mergeMarkers(match.bucket[match.index], rec);
      merged++;
    } else {
      const key = cellKey(rec.lat, rec.lon);
      const bucket = grid.get(key);
      if (bucket) bucket.push(rec);
      else grid.set(key, [rec]);
    }
  }

  const markers: NormalizedMarker[] = [];
  for (const bucket of grid.values()) markers.push(...bucket);
  return { markers, merged };
}

/* ------------------------------------------------------------------ */
/* Import                                                              */
/* ------------------------------------------------------------------ */

async function insertMarkers(records: NormalizedMarker[]): Promise<void> {
  if (!records.length) return;
  const db = await getDb();

  const stmt = await db.prepareAsync(
    `INSERT INTO markers
       (id, name, lat, lon, description, state, era, category,
        erected_by, erected_year, source_url, image_url, image_credit,
        hmdb_id, wikidata_id, inscription_source, name_synthesized,
        decade, conflict, subcategory, subject_year, sign_color)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       lat = excluded.lat,
       lon = excluded.lon,
       description = COALESCE(excluded.description, markers.description),
       state = COALESCE(excluded.state, markers.state),
       era = COALESCE(excluded.era, markers.era),
       category = COALESCE(excluded.category, markers.category),
       erected_by = COALESCE(excluded.erected_by, markers.erected_by),
       erected_year = COALESCE(excluded.erected_year, markers.erected_year),
       source_url = COALESCE(excluded.source_url, markers.source_url),
       image_url = COALESCE(excluded.image_url, markers.image_url),
       image_credit = COALESCE(excluded.image_credit, markers.image_credit),
       hmdb_id = COALESCE(excluded.hmdb_id, markers.hmdb_id),
       wikidata_id = COALESCE(excluded.wikidata_id, markers.wikidata_id),
       inscription_source = COALESCE(excluded.inscription_source, markers.inscription_source),
       name_synthesized = excluded.name_synthesized,
       decade = COALESCE(excluded.decade, markers.decade),
       conflict = COALESCE(excluded.conflict, markers.conflict),
       subcategory = COALESCE(excluded.subcategory, markers.subcategory),
       subject_year = COALESCE(excluded.subject_year, markers.subject_year),
       sign_color = excluded.sign_color`,
  );

  try {
    // One transaction per tile keeps the write fast without holding a huge lock.
    await db.withTransactionAsync(async () => {
      for (const m of records) {
        await stmt.executeAsync([
          m.id, m.name, m.lat, m.lon, m.description, m.state, m.era, m.category,
          m.erected_by, m.erected_year, m.source_url, m.image_url, m.image_credit,
          m.hmdb_id, m.wikidata_id, m.inscription_source, m.name_synthesized,
          m.decade, m.conflict, m.subcategory, m.subject_year, m.sign_color,
        ]);
      }
    });
  } finally {
    await stmt.finalizeAsync();
  }
}

/**
 * Full national import. Walks the tile list one at a time — Overpass rejects
 * concurrent heavy queries from one client — reporting progress as it goes.
 * A tile that fails every mirror is recorded and skipped rather than aborting
 * the whole download; the weekly refresh will pick it up.
 */
export async function importAllMarkers(
  onProgress?: (p: SyncProgress) => void,
  signal?: AbortSignal,
): Promise<SyncProgress> {
  const tiles = US_DOWNLOAD_TILES;
  const progress: SyncProgress = {
    phase: 'starting',
    fraction: 0,
    message: 'Contacting OpenStreetMap…',
    tilesDone: 0,
    tilesTotal: tiles.length,
    markersImported: 0,
    duplicatesMerged: 0,
    failedTiles: [],
    photosAdded: 0,
    hmdbLinked: 0,
  };
  const emit = () => onProgress?.({ ...progress });
  emit();

  for (const tile of tiles) {
    if (signal?.aborted) throw new Error('Import cancelled');

    progress.phase = 'downloading';
    progress.message = `Downloading ${tile.label}…`;
    emit();

    let nodes: OverpassNode[] = [];
    try {
      nodes = await fetchTile(tile.bounds, signal);
    } catch (err) {
      progress.failedTiles.push(tile.label);
      progress.tilesDone++;
      progress.fraction = progress.tilesDone / tiles.length;
      progress.message = `Skipped ${tile.label} — will retry later`;
      emit();
      continue;
    }

    progress.phase = 'importing';
    progress.message = `Saving ${tile.label}…`;
    emit();

    const normalized = nodes
      .map(normalizeOsmNode)
      .filter((m): m is NormalizedMarker => m !== null);
    const { markers, merged } = dedupeById(normalized);

    await insertMarkers(markers);

    progress.markersImported += markers.length;
    progress.duplicatesMerged += merged;
    progress.tilesDone++;
    progress.fraction = progress.tilesDone / tiles.length;
    emit();
  }

  // Open-data state databases (Pennsylvania today; more states join the
  // registry in services/stateData.ts). Best-effort, like the enrichment
  // pass — a failed portal must not invalidate a completed OSM import.
  for (const source of STATE_OPEN_DATA_SOURCES) {
    if (signal?.aborted) throw new Error('Import cancelled');
    progress.phase = 'importing';
    progress.message = `Importing ${source.label} marker database…`;
    emit();
    try {
      const records = await source.fetch(signal);
      const { inserted, mergedIntoExisting } = await importFromSecondarySource(records);
      progress.markersImported += inserted;
      progress.duplicatesMerged += mergedIntoExisting;
    } catch (err) {
      // Offline or the portal is down; the weekly refresh will retry. The
      // warning goes to logcat so a silently-empty state import is diagnosable
      // (the emulator's Texas import failed here once with nothing logged).
      console.warn(`[waymark] ${source.key} import failed`, err);
    }
    emit();
  }

  // Final pass: attach the HMDB ids and photographs Wikidata knows about.
  // Best-effort — a failure here must not invalidate a completed import.
  try {
    progress.phase = 'importing';
    progress.message = 'Adding photos and HMDB links…';
    emit();
    const enrichment = await applyWikidataEnrichment(undefined, signal);
    progress.photosAdded = enrichment.photos;
    progress.hmdbLinked = enrichment.matched;
  } catch {
    // Offline, rate-limited, or the query service is down. The markers are
    // already imported and usable without it.
  }

  await setSetting('last_updated', String(Date.now()));
  await setSetting('marker_count', String(await getMarkerCount()));

  progress.phase = 'done';
  progress.fraction = 1;
  progress.message =
    progress.failedTiles.length > 0
      ? `${progress.markersImported.toLocaleString()} markers ready (${progress.failedTiles.length} region${progress.failedTiles.length === 1 ? '' : 's'} to retry)`
      : `${progress.markersImported.toLocaleString()} markers ready`;
  emit();
  return progress;
}

/** True when the marker table is empty and the first-launch flow should run. */
export async function needsInitialImport(): Promise<boolean> {
  return (await getMarkerCount()) === 0;
}

/** True when the weekly silent refresh is due. */
export async function isRefreshDue(): Promise<boolean> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM settings WHERE key = 'last_updated'",
  );
  if (!row?.value) return true;
  return Date.now() - Number(row.value) > WEEKLY_MS;
}

/**
 * Refreshes a single region around the user rather than the whole country —
 * this is what the weekly background task runs, so it stays cheap on data.
 */
export async function refreshNear(lat: number, lon: number, padDeg = 1.0): Promise<number> {
  const bounds: Bounds = [lat - padDeg, lon - padDeg, lat + padDeg, lon + padDeg];
  const nodes = await fetchTile(bounds);
  const normalized = nodes
    .map(normalizeOsmNode)
    .filter((m): m is NormalizedMarker => m !== null);
  const { markers } = dedupeById(normalized);
  await insertMarkers(markers);
  await setSetting('last_updated', String(Date.now()));
  return markers.length;
}

/**
 * Imports records from a secondary source (a state marker database), deduping
 * against what is already in SQLite rather than only within the batch.
 *
 * The national OSM import doesn't need this — OSM node ids are stable, so
 * re-importing the same node upserts by primary key. A state source has its own
 * id space, so the only way to recognise "this is the marker OSM already has"
 * is by proximity. State batches are small enough (hundreds to low thousands)
 * that a per-record neighbourhood query is affordable.
 *
 * Nothing calls this in v1 — no state datasets have been supplied yet — but the
 * normalize → dedupe → merge contract is here so adding one is a mapping
 * function and a call, not a redesign.
 */
export async function importFromSecondarySource(
  records: NormalizedMarker[],
): Promise<{ inserted: number; mergedIntoExisting: number }> {
  const db = await getDb();
  const toInsert: NormalizedMarker[] = [];
  let mergedIntoExisting = 0;

  // 50 m expressed in degrees, generous at any US latitude.
  const pad = DEDUPE_RADIUS_M / 111_320 * 1.5;

  for (const rec of records) {
    const neighbours = await db.getAllAsync<NormalizedMarker>(
      `SELECT * FROM markers
        WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?`,
      rec.lat - pad, rec.lat + pad, rec.lon - pad, rec.lon + pad,
    );

    const existing = neighbours.find((n) => isLikelySameMarker(rec, n));

    if (existing) {
      // Merge into the record already stored, keeping its id so saved bookmarks
      // and alert history stay pointed at the same row.
      const merged = mergeMarkers(existing, rec);
      await db.runAsync(
        `UPDATE markers SET
           name = ?, description = ?, state = ?, era = ?, category = ?,
           erected_by = ?, erected_year = ?, source_url = ?, image_url = ?, sign_color = ?
         WHERE id = ?`,
        merged.name, merged.description, merged.state, merged.era, merged.category,
        merged.erected_by, merged.erected_year, merged.source_url, merged.image_url,
        merged.sign_color, existing.id,
      );
      mergedIntoExisting++;
    } else {
      toInsert.push(rec);
    }
  }

  await insertMarkers(toInsert);
  return { inserted: toInsert.length, mergedIntoExisting };
}

/* ------------------------------------------------------------------ */
/* Wikidata enrichment — photos and HMDB ids                           */
/* ------------------------------------------------------------------ */

const WIKIDATA_SPARQL = 'https://query.wikidata.org/sparql';

/**
 * Pulls the markers Wikidata knows the HMDB number for.
 *
 * This is the only route to HMDB data that doesn't involve scraping: HMDB
 * itself sits behind a Cloudflare bot challenge that 403s every automated
 * request, so its pages can only be opened by a real browser — which is what
 * the in-app Custom Tab is.
 *
 * Coverage is small (a few hundred markers against HMDB's ~200,000), so treat
 * this as a bonus layer over OSM rather than a source in its own right. What it
 * does give is a verified HMDB id — an exact deep link instead of a search —
 * and a freely licensed photograph, which nothing else in the pipeline has.
 */
export async function fetchWikidataEnrichment(signal?: AbortSignal): Promise<
  Array<{ hmdbId: string; lat: number; lon: number; imageUrl: string | null; label: string }>
> {
  const query = `SELECT ?item ?itemLabel ?hmdb ?coord ?image WHERE {
    ?item wdt:P7883 ?hmdb .
    ?item wdt:P625 ?coord .
    OPTIONAL { ?item wdt:P18 ?image . }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
  }`;

  const res = await fetch(`${WIKIDATA_SPARQL}?query=${encodeURIComponent(query)}`, {
    headers: {
      Accept: 'application/sparql-results+json',
      // The Wikidata query service requires a descriptive User-Agent.
      'User-Agent': 'Waymark/2.0 (historical marker app)',
    },
    signal,
  });
  if (!res.ok) throw new Error(`Wikidata returned ${res.status}`);

  const json = (await res.json()) as {
    results: { bindings: Array<Record<string, { value: string }>> };
  };

  const out: Array<{ hmdbId: string; lat: number; lon: number; imageUrl: string | null; label: string }> = [];
  for (const row of json.results.bindings) {
    // Coordinates arrive as WKT: "Point(-75.16 39.95)" — longitude first.
    const m = row.coord?.value.match(/Point\(([-\d.]+)\s+([-\d.]+)\)/);
    if (!m || !row.hmdb) continue;
    const lon = parseFloat(m[1]);
    const lat = parseFloat(m[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    out.push({
      hmdbId: row.hmdb.value,
      lat,
      lon,
      imageUrl: row.image?.value ?? null,
      label: row.itemLabel?.value ?? '',
    });
  }
  return out;
}

/**
 * Attaches Wikidata's HMDB ids and photographs to markers already imported,
 * matching by proximity. Never creates rows — this only enriches what OSM
 * already put on the map.
 */
export async function applyWikidataEnrichment(
  onProgress?: (matched: number, total: number) => void,
  signal?: AbortSignal,
): Promise<{ matched: number; photos: number }> {
  const db = await getDb();
  const entries = await fetchWikidataEnrichment(signal);

  // Wikidata and OSM place the same marker independently, so allow a little
  // more slack here than the strict 50 m same-source rule.
  const RADIUS_M = 120;
  const pad = (RADIUS_M / 111_320) * 1.5;

  let matched = 0;
  let photos = 0;

  for (const entry of entries) {
    if (signal?.aborted) break;
    const neighbours = await db.getAllAsync<{ id: string; lat: number; lon: number }>(
      'SELECT id, lat, lon FROM markers WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?',
      entry.lat - pad, entry.lat + pad, entry.lon - pad, entry.lon + pad,
    );

    let best: { id: string; d: number } | null = null;
    for (const n of neighbours) {
      const d = haversineMeters(entry.lat, entry.lon, n.lat, n.lon);
      if (d <= RADIUS_M && (!best || d < best.d)) best = { id: n.id, d };
    }
    if (!best) continue;

    // Wikidata hands back Commons URLs over plain http. Android blocks
    // cleartext traffic by default, so leaving that alone means every photo
    // fails to load with no error surfaced anywhere. Force https and cap the
    // width — the originals are frequently 5–10 MB.
    const imageUrl = entry.imageUrl
      ? `${entry.imageUrl.replace(/^http:\/\//i, 'https://')}${entry.imageUrl.includes('?') ? '' : '?width=800'}`
      : null;

    await db.runAsync(
      `UPDATE markers SET
         hmdb_id = COALESCE(hmdb_id, ?),
         image_url = COALESCE(image_url, ?),
         image_credit = CASE WHEN image_url IS NULL AND ? IS NOT NULL
                             THEN 'Wikimedia Commons' ELSE image_credit END
       WHERE id = ?`,
      entry.hmdbId, imageUrl, imageUrl, best.id,
    );
    matched++;
    if (imageUrl) photos++;
    onProgress?.(matched, entries.length);
  }

  return { matched, photos };
}
