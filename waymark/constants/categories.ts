/**
 * Filter taxonomy.
 *
 * v1 mixed categories and eras into one flat chip row ("People", "Civil War",
 * "Industrial"…), which meant "Industrial" was simultaneously a kind of thing
 * and a period, and "Modern" meant nothing at all. v2 splits them into
 * independent axes that can be combined: a marker can be a Structure, of type
 * Industrial, from the 1800s, tied to no conflict.
 *
 * Every value is derived from the marker's own text by keyword rules, and any
 * axis that doesn't match is left null. A null is honest; a guess is not.
 */

/* ------------------------------------------------------------------ */
/* Axes                                                                */
/* ------------------------------------------------------------------ */

/** When the commemorated event/person/place belongs, by period. */
export const DECADES = ['1600s', '1700s', '1800s', '1900–1950', '1950–2000', '2000s'] as const;
export type Decade = (typeof DECADES)[number];

/** Named conflicts, which cut across periods and are how people actually search. */
export const CONFLICTS = [
  'Revolutionary War',
  'War of 1812',
  'Civil War',
  'World War I',
  'World War II',
  'Korean War',
  'Vietnam War',
  'Gulf War',
] as const;
export type Conflict = (typeof CONFLICTS)[number];

/** Top-level kind of subject. "Places" became "Structures" — it's what they are. */
export const CATEGORIES = ['People', 'Structures', 'Events'] as const;
export type Category = (typeof CATEGORIES)[number];

export const PEOPLE_ROLES = [
  'Athlete', 'Musician', 'Politician', 'Activist',
  'Scientist', 'Military', 'Religious', 'Other',
] as const;
export type PeopleRole = (typeof PEOPLE_ROLES)[number];

export const STRUCTURE_TYPES = [
  'Industrial', 'Cultural/Arts', 'Commercial',
  'Religious', 'Government', 'Transportation',
] as const;
export type StructureType = (typeof STRUCTURE_TYPES)[number];

/** Sub-filters available once a category is chosen. Events has none by design. */
export const SUBFILTERS: Record<Category, readonly string[]> = {
  People: PEOPLE_ROLES,
  Structures: STRUCTURE_TYPES,
  Events: [],
};

/* ------------------------------------------------------------------ */
/* Derivation                                                          */
/* ------------------------------------------------------------------ */

const CONFLICT_RULES: Array<{ value: Conflict; pattern: RegExp }> = [
  { value: 'Revolutionary War', pattern: /\b(revolution(ary)?\s*war|continental army|17(7[5-9]|8[0-3])|valley forge|yorktown|lexington|concord|minutemen|redcoats?|loyalists?)\b/i },
  { value: 'War of 1812', pattern: /\b(war of 1812|18(1[2-5])|fort mchenry|star.spangled|tecumseh|impressment)\b/i },
  { value: 'Civil War', pattern: /\b(civil war|confederat\w*|union army|18(6[0-5])|secession|gettysburg|antietam|bull run|vicksburg|appomattox|g\.?a\.?r\.?)\b/i },
  { value: 'World War I', pattern: /\b(world war i\b|wwi\b|world war one|great war|191[4-8]|doughboy|meuse.argonne|belleau wood|armistice)\b/i },
  { value: 'World War II', pattern: /\b(world war ii|wwii|world war two|19(3[9]|4[0-5])|pearl harbor|d.day|normandy|iwo jima|holocaust)\b/i },
  { value: 'Korean War', pattern: /\b(korean war|korean conflict|19(5[0-3])|chosin|inchon|panmunjom)\b/i },
  { value: 'Vietnam War', pattern: /\b(vietnam|viet nam|19(6[0-9]|7[0-5])\s*(war|conflict)|tet offensive|khe sanh)\b/i },
  { value: 'Gulf War', pattern: /\b(gulf war|desert storm|desert shield|operation iraqi freedom|199[01])\b/i },
];

export function deriveConflict(text: string): Conflict | null {
  for (const rule of CONFLICT_RULES) if (rule.pattern.test(text)) return rule.value;
  return null;
}

/**
 * Period from any explicit year in the text. Prefers the earliest plausible
 * year, since markers usually lead with the date of the thing commemorated.
 */
export function deriveDecade(text: string, erectedYear?: number | null): Decade | null {
  const years = [...text.matchAll(/\b(1[5-9]\d{2}|20[0-2]\d)\b/g)]
    .map((m) => parseInt(m[1], 10))
    .filter((y) => y >= 1500 && y <= new Date().getFullYear());

  // The erection year is a fallback, not a preference: a 1947 plaque about a
  // 1777 battle belongs in the 1700s.
  const year = years.length ? Math.min(...years) : erectedYear ?? null;
  if (year === null) return null;
  return decadeForYear(year);
}

export function decadeForYear(year: number): Decade | null {
  if (year < 1600) return null;
  if (year < 1700) return '1600s';
  if (year < 1800) return '1700s';
  if (year < 1900) return '1800s';
  if (year < 1950) return '1900–1950';
  if (year < 2000) return '1950–2000';
  return '2000s';
}

const CATEGORY_RULES: Array<{ value: Category; pattern: RegExp }> = [
  { value: 'Events', pattern: /\b(battle|massacre|raid|siege|treaty|convention|riot|strike|flood|fire|disaster|wreck|signing|expedition|march|campaign|encampment|skirmish|uprising|explosion|landing|surrender)\b/i },
  { value: 'People', pattern: /\b(birthplace|home of|residence of|grave|buried|burial|memorial to|in memory of|statesman|general|governor|president|author|poet|inventor|physician|reverend|chief|born here|lived here|died here|dedicated to (?:the )?(?:men|women|those))\b/i },
  { value: 'Structures', pattern: /\b(church|meeting ?house|school|college|university|tavern|inn|mill|bridge|fort|courthouse|station|depot|cemetery|district|village|house|farm|park|trail|road|furnace|factory|works|mine|library|theat(?:re|er)|hall|bank|store|hotel)\b/i },
];

export function deriveCategory(text: string): Category | null {
  for (const rule of CATEGORY_RULES) if (rule.pattern.test(text)) return rule.value;
  return null;
}

const ROLE_RULES: Array<{ value: PeopleRole; pattern: RegExp }> = [
  { value: 'Athlete', pattern: /\b(athlete|baseball|football|basketball|boxer|olympic|pitcher|quarterback|coach|ballplayer)\b/i },
  { value: 'Musician', pattern: /\b(musician|composer|singer|jazz|blues|band ?leader|songwriter|orchestra|violinist|pianist)\b/i },
  { value: 'Politician', pattern: /\b(governor|senator|congressman|congresswoman|president|mayor|statesman|legislator|judge|justice|diplomat|delegate)\b/i },
  { value: 'Activist', pattern: /\b(abolitionis|suffrag|civil rights|activist|reformer|labor leader|organizer|underground railroad)\b/i },
  { value: 'Scientist', pattern: /\b(scientist|inventor|physician|surgeon|naturalist|botanist|astronomer|engineer|chemist|researcher)\b/i },
  { value: 'Military', pattern: /\b(general|colonel|captain|lieutenant|admiral|sergeant|private|soldier|veteran|regiment|infantry|cavalry|medal of honor)\b/i },
  { value: 'Religious', pattern: /\b(reverend|bishop|priest|pastor|minister|rabbi|missionary|congregation|quaker|methodist|baptist)\b/i },
];

export function derivePeopleRole(text: string): PeopleRole | null {
  for (const rule of ROLE_RULES) if (rule.pattern.test(text)) return rule.value;
  return null;
}

const STRUCTURE_RULES: Array<{ value: StructureType; pattern: RegExp }> = [
  { value: 'Industrial', pattern: /\b(furnace|foundry|ironworks?|steel|mill|colliery|coal|mine|factory|tannery|quarry|forge|refinery|works|plant)\b/i },
  { value: 'Transportation', pattern: /\b(canal|railroad|railway|locomotive|depot|station|bridge|turnpike|ferry|airport|trail|highway|toll)\b/i },
  { value: 'Religious', pattern: /\b(church|chapel|meeting ?house|synagogue|temple|mosque|cathedral|mission|cemetery|burial ground)\b/i },
  { value: 'Government', pattern: /\b(courthouse|city hall|capitol|post office|fort|armory|arsenal|jail|prison|town hall|customs)\b/i },
  { value: 'Cultural/Arts', pattern: /\b(theat(?:re|er)|museum|library|opera|gallery|school|college|university|academy|institute|auditorium)\b/i },
  { value: 'Commercial', pattern: /\b(store|shop|market|bank|hotel|inn|tavern|warehouse|brewery|distillery|newspaper|office)\b/i },
];

export function deriveStructureType(text: string): StructureType | null {
  for (const rule of STRUCTURE_RULES) if (rule.pattern.test(text)) return rule.value;
  return null;
}

/** Sub-filter appropriate to the derived category, or null. */
export function deriveSubcategory(category: Category | null, text: string): string | null {
  if (category === 'People') return derivePeopleRole(text) ?? 'Other';
  if (category === 'Structures') return deriveStructureType(text);
  return null;
}

/**
 * Pulls the year the marker was *erected*.
 *
 * Deliberately requires an erection verb nearby. A bare-year fallback looks
 * tempting but is actively wrong: most inscriptions are full of dates from the
 * events they describe, so "Battle of Gettysburg, 1863" would be rendered as
 * "Erected 1863" — a plausible-looking fabrication on the detail screen.
 */
export function deriveErectedYear(text: string): number | null {
  const m =
    text.match(/\b(?:erected|dedicated|placed|installed|unveiled)\b[^0-9]{0,24}(1[6-9]\d{2}|20[0-2]\d)\b/i) ??
    text.match(/\b(1[6-9]\d{2}|20[0-2]\d)\b[^0-9]{0,16}\bby the\b/i);
  if (!m) return null;
  const year = parseInt(m[1], 10);
  return year >= 1600 && year <= new Date().getFullYear() ? year : null;
}

/** The earliest year mentioned — used for the "Year" sort. */
export function deriveSubjectYear(text: string): number | null {
  const years = [...text.matchAll(/\b(1[5-9]\d{2}|20[0-2]\d)\b/g)].map((m) => parseInt(m[1], 10));
  return years.length ? Math.min(...years) : null;
}

/* ------------------------------------------------------------------ */
/* Legacy compatibility                                                */
/* ------------------------------------------------------------------ */

/**
 * v1's flat era vocabulary. The `markers.era` column still holds these for rows
 * imported before the v3 schema, and the alert-category filter still uses them,
 * so the mapping stays until a re-import has run.
 */
export const ERAS = [
  'Colonial', 'Revolutionary War', 'Civil War', 'Industrial', 'Modern',
] as const;
export type Era = (typeof ERAS)[number];

export function deriveEra(text: string): Era | null {
  const conflict = deriveConflict(text);
  if (conflict === 'Revolutionary War') return 'Revolutionary War';
  if (conflict === 'Civil War') return 'Civil War';
  if (/\b(colonial|colony|1[5-7]\d{2}|pilgrim|puritan|william penn|french and indian)\b/i.test(text)) return 'Colonial';
  if (deriveStructureType(text) === 'Industrial') return 'Industrial';
  if (conflict) return 'Modern';
  return null;
}

/** Everything the alert-category chips offer. */
export const ALL_FILTERS: string[] = [...CATEGORIES, ...CONFLICTS];

export function isEra(filter: string): boolean {
  return (ERAS as readonly string[]).includes(filter);
}
