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
/* Registry                                                            */
/* ------------------------------------------------------------------ */

/**
 * Every open-data state Waymark knows how to import. Pennsylvania is the
 * first entry (verified live: 2,603 markers with full text + coordinates);
 * Texas and further states join here as their portals are wired up.
 */
export const STATE_OPEN_DATA_SOURCES: StateSource[] = [
  { key: 'pa', label: 'Pennsylvania', fetch: fetchPaMarkers },
];