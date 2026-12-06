import * as SQLite from 'expo-sqlite';

import { ERAS } from '@/constants/categories';

export const DB_NAME = 'waymark.db';

/** Bump when the schema below changes; `migrate` runs the gap. */
const SCHEMA_VERSION = 3;

export type Marker = {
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
  image_credit: string | null;
  hmdb_id: string | null;
  wikidata_id: string | null;
  inscription_source: string | null;
  name_synthesized: number;
  /** v3 filter axes — see constants/categories.ts */
  decade: string | null;
  conflict: string | null;
  subcategory: string | null;
  subject_year: number | null;
  sign_color: string;
};

/** A marker plus a computed distance, as returned by proximity queries. */
export type MarkerWithDistance = Marker & { distance_m: number };

export type SettingsMap = Record<string, string>;

export type ExclusionZone = {
  id: number;
  type: 'zip' | 'city' | 'polygon';
  value: string;
  label: string | null;
};

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/**
 * Opens (once) and returns the shared database handle. Safe to call from the
 * background task as well as the UI — both await the same promise.
 */
export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await migrate(db);
      return db;
    })().catch((err) => {
      // Don't cache a rejected promise — let the next caller retry.
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

export const DEFAULT_SETTINGS: SettingsMap = {
  alert_distance_driving: '1', // miles
  alert_distance_walking: '500', // feet
  notifications_enabled: 'true',
  sound_enabled: 'false',
  categories_enabled: JSON.stringify([
    'People', 'Places', 'Events',
    'Colonial', 'Revolutionary War', 'Civil War', 'Industrial', 'Modern',
  ]),
  travel_mode: 'driving', // 'driving' | 'walking'
  theme: 'dark', // 'dark' | 'light' | 'system'
  background_alerts_enabled: 'true',
  voice_commands_enabled: 'true',
  tts_enabled: 'true',
};

async function migrate(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL;');

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current >= SCHEMA_VERSION) return;

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS markers (
      id           TEXT PRIMARY KEY,
      name         TEXT NOT NULL,
      lat          REAL NOT NULL,
      lon          REAL NOT NULL,
      description  TEXT,
      state        TEXT,
      era          TEXT,
      category     TEXT,
      erected_by   TEXT,
      erected_year INTEGER,
      source_url   TEXT,
      image_url    TEXT,
      image_credit TEXT,
      hmdb_id      TEXT,
      wikidata_id  TEXT,
      inscription_source TEXT,
      name_synthesized   INTEGER DEFAULT 0,
      decade       TEXT,
      conflict     TEXT,
      subcategory  TEXT,
      subject_year INTEGER,
      sign_color   TEXT DEFAULT 'blue'
    );

    CREATE INDEX IF NOT EXISTS idx_markers_coords ON markers(lat, lon);
    CREATE INDEX IF NOT EXISTS idx_markers_state  ON markers(state);

    CREATE TABLE IF NOT EXISTS saved_markers (
      marker_id TEXT PRIMARY KEY REFERENCES markers(id),
      saved_at  INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS exclusion_zones (
      id    INTEGER PRIMARY KEY AUTOINCREMENT,
      type  TEXT NOT NULL,
      value TEXT NOT NULL,
      label TEXT
    );

    -- Not in the spec's DDL, but the spec's background-detection section calls
    -- for a TTL table so the same marker isn't announced twice on one trip.
    CREATE TABLE IF NOT EXISTS alerted_markers (
      marker_id  TEXT PRIMARY KEY,
      alerted_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_alerted_at ON alerted_markers(alerted_at);
  `);

  // Seed default settings without clobbering anything the user already changed.
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await db.runAsync(
      'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)',
      key,
      value,
    );
  }

  // v2 columns. Added with ALTER so an existing install keeps its downloaded
  // markers and its saved bookmarks instead of re-importing the country.
  if (current < 2) {
    const v2Columns: Array<[string, string]> = [
      ['image_credit', 'TEXT'],
      ['hmdb_id', 'TEXT'],
      ['wikidata_id', 'TEXT'],
      ['inscription_source', 'TEXT'],
      ['name_synthesized', 'INTEGER DEFAULT 0'],
    ];
    for (const [column, type] of v2Columns) {
      try {
        await db.execAsync(`ALTER TABLE markers ADD COLUMN ${column} ${type}`);
      } catch {
        // Already present — the migration is being re-run on a partly
        // upgraded database. Adding a column twice is not an error worth
        // failing the whole boot over.
      }
    }
    await db.execAsync('CREATE INDEX IF NOT EXISTS idx_markers_hmdb ON markers(hmdb_id)');
  }

  // v3 filter axes: category/era became independent dimensions.
  if (current < 3) {
    const v3Columns: Array<[string, string]> = [
      ['decade', 'TEXT'],
      ['conflict', 'TEXT'],
      ['subcategory', 'TEXT'],
      ['subject_year', 'INTEGER'],
    ];
    for (const [column, type] of v3Columns) {
      try {
        await db.execAsync(`ALTER TABLE markers ADD COLUMN ${column} ${type}`);
      } catch {
        // Column already present; see the v2 note above.
      }
    }
    await db.execAsync('CREATE INDEX IF NOT EXISTS idx_markers_conflict ON markers(conflict)');
    await db.execAsync('CREATE INDEX IF NOT EXISTS idx_markers_decade ON markers(decade)');
  }

  await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

export async function getSettings(): Promise<SettingsMap> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM settings',
  );
  const out: SettingsMap = { ...DEFAULT_SETTINGS };
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export async function getSetting(key: string): Promise<string | undefined> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    key,
  );
  return row?.value ?? DEFAULT_SETTINGS[key];
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value,
  );
}

/* ------------------------------------------------------------------ */
/* Markers                                                             */
/* ------------------------------------------------------------------ */

export async function getMarkerCount(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM markers');
  return row?.n ?? 0;
}

export async function getMarkerById(id: string): Promise<Marker | null> {
  const db = await getDb();
  return db.getFirstAsync<Marker>('SELECT * FROM markers WHERE id = ?', id);
}

/**
 * Markers inside a lat/lon box. This is the hot path for both the map viewport
 * and the background proximity check — it rides the idx_markers_coords index
 * and never scans the table.
 */
export async function getMarkersInBounds(
  south: number,
  west: number,
  north: number,
  east: number,
  limit = 400,
): Promise<Marker[]> {
  const db = await getDb();
  return db.getAllAsync<Marker>(
    `SELECT * FROM markers
      WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?
      LIMIT ?`,
    south, north, west, east, limit,
  );
}

export type SearchFilters = {
  categories?: string[];
  /** Sub-filter values (People roles / Structure types), OR-ed together. */
  subcategories?: string[];
  decades?: string[];
  conflicts?: string[];
  states?: string[];
};

export type SearchOptions = {
  query?: string;
  filters?: SearchFilters;
  sort?: 'distance' | 'name' | 'year-old' | 'year-new';
  origin?: { lat: number; lon: number };
  /** Hard cap on how far results may be, in meters. */
  maxDistanceMeters?: number;
  /** Page size. */
  limit?: number;
  /** Rows already shown, for pagination. */
  offset?: number;
};

export type SearchResult = {
  markers: MarkerWithDistance[];
  /** True when more rows exist past this page. */
  hasMore: boolean;
};

/**
 * Explore-screen search.
 *
 * Filter axes are independent and AND-ed with each other, while values within
 * one axis are OR-ed — so "People + Military + 1800s" means a military person
 * from the 1800s, which is how the chips read.
 *
 * Distance is applied as a real filter, not a suggestion. v1 sorted by distance
 * but never bounded it, so "15 markers nearby" could include one 82 miles away.
 */
export async function searchMarkers(opts: SearchOptions): Promise<SearchResult> {
  const db = await getDb();
  const {
    query, filters = {}, sort = 'distance', origin,
    maxDistanceMeters, limit = 50, offset = 0,
  } = opts;

  const where: string[] = [];
  const params: SQLite.SQLiteBindValue[] = [];

  if (query && query.trim()) {
    where.push('(name LIKE ? OR description LIKE ?)');
    const like = `%${query.trim()}%`;
    params.push(like, like);
  }

  const axis = (column: string, values?: string[]) => {
    if (!values || values.length === 0) return;
    where.push(`${column} IN (${values.map(() => '?').join(',')})`);
    params.push(...values);
  };
  axis('category', filters.categories);
  axis('subcategory', filters.subcategories);
  axis('decade', filters.decades);
  axis('conflict', filters.conflicts);
  axis('state', filters.states);

  // A geographic pre-filter keeps SQLite on the coords index instead of
  // scanning the whole country before the distance sort runs in JS.
  if (origin && maxDistanceMeters) {
    const dLat = maxDistanceMeters / 111_320;
    const dLon = dLat / Math.max(Math.cos((origin.lat * Math.PI) / 180), 0.01);
    where.push('lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?');
    params.push(origin.lat - dLat, origin.lat + dLat, origin.lon - dLon, origin.lon + dLon);
  }

  const whereSql = where.length ? ` WHERE ${where.join(' AND ')}` : '';

  // Name and year sorts can be paged in SQL directly.
  if (sort !== 'distance') {
    const orderBy =
      sort === 'name' ? 'name COLLATE NOCASE ASC'
        : sort === 'year-old' ? 'subject_year IS NULL, subject_year ASC, name COLLATE NOCASE ASC'
        : 'subject_year IS NULL, subject_year DESC, name COLLATE NOCASE ASC';

    const rows = await db.getAllAsync<Marker>(
      `SELECT * FROM markers${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
      [...params, limit + 1, offset],
    );
    const page = rows.slice(0, limit);
    return {
      markers: page.map((m) => ({
        ...m,
        distance_m: origin ? haversineMeters(origin.lat, origin.lon, m.lat, m.lon) : Number.NaN,
      })),
      hasMore: rows.length > limit,
    };
  }

  // Distance sort has to rank in JS, so pull a bounded candidate set first.
  const CANDIDATE_CAP = 1500;
  const rows = await db.getAllAsync<Marker>(
    `SELECT * FROM markers${whereSql} LIMIT ?`,
    [...params, CANDIDATE_CAP],
  );

  let ranked: MarkerWithDistance[] = rows.map((m) => ({
    ...m,
    distance_m: origin ? haversineMeters(origin.lat, origin.lon, m.lat, m.lon) : Number.NaN,
  }));

  if (origin) {
    if (maxDistanceMeters) ranked = ranked.filter((m) => m.distance_m <= maxDistanceMeters);
    ranked.sort((a, b) => a.distance_m - b.distance_m);
  }

  return {
    markers: ranked.slice(offset, offset + limit),
    hasMore: ranked.length > offset + limit,
  };
}

/* ------------------------------------------------------------------ */
/* Saved markers                                                       */
/* ------------------------------------------------------------------ */

export async function isSaved(markerId: string): Promise<boolean> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ marker_id: string }>(
    'SELECT marker_id FROM saved_markers WHERE marker_id = ?',
    markerId,
  );
  return !!row;
}

export async function toggleSaved(markerId: string): Promise<boolean> {
  const db = await getDb();
  if (await isSaved(markerId)) {
    await db.runAsync('DELETE FROM saved_markers WHERE marker_id = ?', markerId);
    return false;
  }
  await db.runAsync(
    'INSERT INTO saved_markers (marker_id, saved_at) VALUES (?, ?)',
    markerId,
    Date.now(),
  );
  return true;
}

export async function getSavedMarkers(): Promise<Array<Marker & { saved_at: number }>> {
  const db = await getDb();
  return db.getAllAsync<Marker & { saved_at: number }>(
    `SELECT m.*, s.saved_at FROM saved_markers s
       JOIN markers m ON m.id = s.marker_id
      ORDER BY s.saved_at DESC`,
  );
}

/* ------------------------------------------------------------------ */
/* Exclusion zones                                                     */
/* ------------------------------------------------------------------ */

export async function getExclusionZones(): Promise<ExclusionZone[]> {
  const db = await getDb();
  return db.getAllAsync<ExclusionZone>('SELECT * FROM exclusion_zones ORDER BY id DESC');
}

export async function addExclusionZone(
  type: ExclusionZone['type'],
  value: string,
  label?: string,
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO exclusion_zones (type, value, label) VALUES (?, ?, ?)',
    type,
    value,
    label ?? null,
  );
}

export async function removeExclusionZone(id: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM exclusion_zones WHERE id = ?', id);
}

/* ------------------------------------------------------------------ */
/* Alert de-duplication (24h TTL, per the spec)                        */
/* ------------------------------------------------------------------ */

export const ALERT_TTL_MS = 24 * 60 * 60 * 1000;

export async function wasRecentlyAlerted(markerId: string): Promise<boolean> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ alerted_at: number }>(
    'SELECT alerted_at FROM alerted_markers WHERE marker_id = ?',
    markerId,
  );
  if (!row) return false;
  return Date.now() - row.alerted_at < ALERT_TTL_MS;
}

export async function recordAlert(markerId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO alerted_markers (marker_id, alerted_at) VALUES (?, ?) ON CONFLICT(marker_id) DO UPDATE SET alerted_at = excluded.alerted_at',
    markerId,
    Date.now(),
  );
}

export async function pruneAlertHistory(): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM alerted_markers WHERE alerted_at < ?', Date.now() - ALERT_TTL_MS);
}

export async function clearAlertHistory(): Promise<void> {
  const db = await getDb();
  await db.execAsync('DELETE FROM alerted_markers');
}

/* ------------------------------------------------------------------ */
/* Geo helpers                                                         */
/* ------------------------------------------------------------------ */

const EARTH_RADIUS_M = 6371008.8;

export function haversineMeters(
  lat1: number, lon1: number,
  lat2: number, lon2: number,
): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

export const METERS_PER_MILE = 1609.344;
export const METERS_PER_FOOT = 0.3048;
