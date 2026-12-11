import { strFromU8, unzipSync } from 'fflate';
import {
  deriveCategory,
  deriveConflict,
  deriveDecade,
  deriveEra,
  deriveSubcategory,
  deriveSubjectYear,
} from '@/constants/categories';
import { signColorFor } from '@/constants/stateColors';
import type { NormalizedMarker } from '@/services/dataSync';

/**
 * Open-data state marker databases.
 *
 * The national OSM import is the backbone, but several US states publish
 * their marker programs as open data — with full inscription text, dedication
 * dates, and (usually) coordinates — in machine-readable form. Each entry
 * below is one such portal; `importAllMarkers` runs every registered source
 * through `importFromSecondarySource`, which dedupes against OSM by proximity
 * + name so a marker both sources know about is merged, not doubled.
 *
 * Adding a state = one fetch/normalize pair and one registry entry.
 * Note the id convention: `state_<key>_<portalId>` — the `state_` prefix is
 * what `mergeMarkers` uses to prefer the state record's name when merging.
 */

export type StateSource = {
  /** Short key used in marker ids, e.g. 'pa'. */
  key: string;
  /** Display name for the progress screen. */
  label: string;
  fetch: (signal?: AbortSignal) => Promise<NormalizedMarker[]>;
};

/* ------------------------------------------------------------------ */
/* Pennsylvania — Pennsylvania Historical & Museum Commission          */
/* ------------------------------------------------------------------ */

const PA_API = 'https://data.pa.gov/resource/xt8f-pzzz.json';
const PA_PAGE_SIZE = 1000;

/** The Socrata row shape; only the fields Waymark uses are typed. */
type PaRecord = {
  id: string;
  name?: string;
  county?: string;
  dedicateddate?: string;
  markertype?: string;
  location?: string;
  markertext?: string;
  latitude?: string;
  longitude?: string;
};

function normalizePaRecord(r: PaRecord): NormalizedMarker | null {
  const name = (r.name ?? '').trim();
  if (!name) return null;

  const lat = parseFloat(r.latitude ?? '');
  const lon = parseFloat(r.longitude ?? '');
  // The markers table requires coordinates; a handful of records lack them.
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  const description = (r.markertext ?? '').trim() || null;
  const classifyText = `${name} ${description ?? ''}`;

  // dedicateddate arrives as "1947-10-13T00:00:00.000"; some are empty.
  const erected_year = r.dedicateddate
    ? parseInt(r.dedicateddate.slice(0, 4), 10) || null
    : null;

  const category = deriveCategory(classifyText);

  return {
    id: `state_pa_${r.id}`,
    name,
    lat,
    lon,
    description,
    state: 'PA',
    era: deriveEra(classifyText),
    category,
    decade: deriveDecade(classifyText, erected_year),
    conflict: deriveConflict(classifyText),
    subcategory: deriveSubcategory(category, classifyText),
    subject_year: deriveSubjectYear(classifyText),
    erected_by: 'Pennsylvania Historical & Museum Commission',
    erected_year,
    source_url: null,
    image_url: null,
    image_credit: null,
    hmdb_id: null,
    wikidata_id: null,
    inscription_source: description ? 'state' : null,
    name_synthesized: 0,
    sign_color: signColorFor('PA'),
  };
}

async function fetchPaMarkers(signal?: AbortSignal): Promise<NormalizedMarker[]> {
  const out: NormalizedMarker[] = [];
  for (let offset = 0; ; offset += PA_PAGE_SIZE) {
    const res = await fetch(`${PA_API}?$limit=${PA_PAGE_SIZE}&$offset=${offset}`, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) throw new Error(`data.pa.gov returned ${res.status}`);
    const rows = (await res.json()) as PaRecord[];
    for (const r of rows) {
      const m = normalizePaRecord(r);
      if (m) out.push(m);
    }
    if (rows.length < PA_PAGE_SIZE) break;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Texas — Texas Historical Commission (THC) Atlas                      */
/* ------------------------------------------------------------------ */

/**
 * THC publishes the whole marker program as one zip-per-request CSV download:
 * POST all 254 county ids, get one zipped CSV with MarkerText (inscription),
 * Year, and UTM coordinates per marker. Verified live 2026-12-10:
 * 17,376 rows, 16,609 carrying inscription text.
 *
 * Unlike Socrata portals, the coordinates arrive as UTM easting/northing per
 * zone (Texas spans UTM zones 13–15), so this importer inverts the projection
 * before normalizing — see utmToLatLon.
 */

const TX_ENDPOINT = 'https://atlas.thc.texas.gov/Data/GetDataDownloadByCountyAndCollection';

/**
 * Generous bounding envelope of Texas, used to reject portal rows whose UTM
 * coordinates invert to an implausible place. Real extremes: Brownsville
 * 25.83 N, the panhandle 36.5 N, El Paso -106.65, Texarkana -94.04 — all well
 * inside this envelope.
 */
const TX_LAT_MIN = 25.5;
const TX_LAT_MAX = 36.9;
const TX_LON_MIN = -106.9;
const TX_LON_MAX = -93.3;

/** Texas has 254 counties; the portal rejects an empty county list. */
const TX_ALL_COUNTIES = JSON.stringify(
  Array.from({ length: 254 }, (_, i) => String(i + 1)),
);

const WGS84_A = 6378137;
const WGS84_F = 1 / 298.257223563;

/**
 * Inverse UTM projection (Snyder, "Map Projections — A Working Manual").
 * Returns WGS84 degrees, or null when the row carries no usable position.
 */
export function utmToLatLon(
  zone: number,
  easting: number,
  northing: number,
): { lat: number; lon: number } | null {
  if (!Number.isFinite(zone) || !Number.isFinite(easting) || !Number.isFinite(northing)) {
    return null;
  }
  const e2 = WGS84_F * (2 - WGS84_F);
  const ep2 = e2 / (1 - e2);
  const k0 = 0.9996;

  const x = easting - 500000; // undo the false easting
  const m = northing / k0;
  const mu = m / (WGS84_A * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 ** 3) / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));

  // Footprint latitude via the standard series, then one corrective pass.
  const lat1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);

  const sp = Math.sin(lat1);
  const cp = Math.cos(lat1);
  const t = Math.tan(lat1);
  const c1 = ep2 * cp * cp;
  const r = (WGS84_A * (1 - e2)) / (1 - e2 * sp * sp) ** 1.5;
  const n1 = WGS84_A / Math.sqrt(1 - e2 * sp * sp);
  const d = x / (k0 * n1);

  const lat =
    lat1 -
    ((n1 * t) / r) *
      ((d * d) / 2 - ((5 + 3 * t * t + 10 * c1 - 4 * c1 * c1 - 9 * ep2) * d ** 4) / 24);
  const lon = ((zone * 6 - 183) * Math.PI) / 180 + (d - ((1 + 2 * t * t + c1) * d ** 3) / 6) / cp;

  return { lat: (lat * 180) / Math.PI, lon: (lon * 180) / Math.PI };
}

/**
 * RFC 4180-style CSV parser: quoted fields, doubled quotes inside them, and
 * newlines inside them (THC's MarkerText is multi-line prose). Returns rows of
 * raw cells, header row included.
 */
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else if (ch === '\r') {
        // CRLF inside quoted prose collapses to a single LF.
        if (src[i + 1] === '\n') i++;
        field += '\n';
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      // A trailing newline must not yield an empty final row.
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
  }
  return rows;
}

/** One CSV body row → a NormalizedMarker, or null when unusable. */
export function txRowToMarker(cells: string[], header: string[]): NormalizedMarker | null {
  const get = (name: string): string => {
    const i = header.indexOf(name);
    return i >= 0 ? (cells[i] ?? '').trim() : '';
  };

  const name = get('Title');
  if (!name) return null;

  const zone = parseInt(get('Utm_Zone'), 10);
  const easting = parseFloat(get('Utm_East'));
  const northing = parseFloat(get('Utm_North'));
  const pos = utmToLatLon(zone, easting, northing);
  if (!pos) return null;
  // Sanity gate: ~40 of 17,376 portal rows carry a northing so far off that
  // the inverse lands outside Texas entirely (a Comfort marker at 48° N). A
  // state row with implausible coordinates would not merge with its OSM twin
  // and would surface as a duplicate in the wrong country, so it is dropped —
  // the envelope is generous enough that every real Texas marker passes.
  if (
    pos.lat < TX_LAT_MIN || pos.lat > TX_LAT_MAX ||
    pos.lon < TX_LON_MIN || pos.lon > TX_LON_MAX
  ) {
    return null;
  }

  const description = get('MarkerText') || null;
  const classifyText = `${name} ${description ?? ''}`;

  const year = parseInt(get('Year'), 10);
  const erected_year = Number.isFinite(year) && year > 1000 ? year : null;

  const category = deriveCategory(classifyText);
  const id = get('MarkerNum') || get('Atlas_Number');

  return {
    id: `state_tx_${id || name.toLowerCase().replace(/\W+/g, '-')}`,
    name,
    lat: pos.lat,
    lon: pos.lon,
    description,
    state: 'TX',
    era: deriveEra(classifyText),
    category,
    decade: deriveDecade(classifyText, erected_year),
    conflict: deriveConflict(classifyText),
    subcategory: deriveSubcategory(category, classifyText),
    subject_year: deriveSubjectYear(classifyText),
    erected_by: 'Texas Historical Commission',
    erected_year,
    source_url: null,
    image_url: null,
    image_credit: null,
    hmdb_id: null,
    wikidata_id: null,
    inscription_source: description ? 'state' : null,
    name_synthesized: 0,
    sign_color: signColorFor('TX'),
  };
}

async function fetchTxMarkers(signal?: AbortSignal): Promise<NormalizedMarker[]> {
  const res = await fetch(TX_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      counties: TX_ALL_COUNTIES,
      collections: '[104]',
      fileType: 'CSV',
    }).toString(),
    signal,
  });
  if (!res.ok) throw new Error(`atlas.thc.texas.gov returned ${res.status}`);

  const entries = unzipSync(new Uint8Array(await res.arrayBuffer()));
  const firstName = Object.keys(entries)[0];
  if (!firstName) return [];
  // strFromU8 rather than TextDecoder: RN/Hermes does not always expose a
  // global TextDecoder, and this was the one silent-failure candidate the
  // emulator's Texas import had that the Pennsylvania one didn't.
  const text = strFromU8(entries[firstName]);

  const rows = parseCsv(text);
  if (rows.length < 2) return [];
  const header = rows[0];
  const out: NormalizedMarker[] = [];
  for (const cells of rows.slice(1)) {
    const m = txRowToMarker(cells, header);
    if (m) out.push(m);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Registry                                                            */
/* ------------------------------------------------------------------ */

/**
 * Every open-data state Waymark knows how to import. Pennsylvania and Texas
 * are wired (verified live 2026-12-10: 2,603 and 17,376 portal rows; 2,546 and
 * 13,646 usable markers once name/coordinate gates apply); further states join
 * here as their portals are explored.
 */
export const STATE_OPEN_DATA_SOURCES: StateSource[] = [
  { key: 'pa', label: 'Pennsylvania', fetch: fetchPaMarkers },
  { key: 'tx', label: 'Texas', fetch: fetchTxMarkers },
];