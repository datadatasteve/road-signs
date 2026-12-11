/**
 * Logic tests for Waymark's pure functions.
 *
 * These run under plain Node, not a device: the modules under test are bundled
 * with esbuild and the native Expo modules are swapped for stubs, so the
 * algorithms exercised here are the exact ones the app ships.
 *
 *   npm run verify
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildSync } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const stub = path.join(here, 'native-stubs.js');
const out = path.join(root, 'node_modules', '.cache', 'waymark-verify.mjs');

buildSync({
  entryPoints: [path.join(here, 'verify-entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: out,
  logLevel: 'error',
  tsconfig: path.join(root, 'tsconfig.json'),
  alias: {
    'expo-sqlite': stub, 'expo-location': stub, 'expo-task-manager': stub,
    'expo-notifications': stub, 'expo-constants': stub, 'react-native': stub,
    'expo-web-browser': stub, 'expo-speech': stub, 'expo-speech-recognition': stub,
  },
});

const m = await import(`file://${out}`);

let pass = 0, fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; console.log(`  FAIL ${name} ${detail}`); }
};

console.log('\n--- geo math ---');
// Philadelphia City Hall -> Independence Hall, known ~1.28 km
const d = m.haversineMeters(39.9526, -75.1635, 39.9489, -75.1500);
check('haversine ≈ 1.2 km', Math.abs(d - 1220) < 120, `got ${d.toFixed(0)} m`);

// 1 mile of latitude
const oneMile = m.haversineMeters(40.0, -75.0, 40.0 + 0.0145, -75.0);
check('1 mile ≈ 0.0145° lat', Math.abs(oneMile - 1609) < 40, `got ${oneMile.toFixed(0)} m`);

console.log('\n--- bounding box radius (cos-lat correction) ---');
const b40 = m.boundsForRadius(40.0, -75.0, 1609.344);
const lonSpan40 = m.haversineMeters(40.0, b40.west, 40.0, b40.east) / 2;
check('lon half-width = radius at 40°N', Math.abs(lonSpan40 - 1609) < 30, `got ${lonSpan40.toFixed(0)} m`);
const b64 = m.boundsForRadius(64.8, -147.7, 1609.344); // Fairbanks, AK
const lonSpan64 = m.haversineMeters(64.8, b64.west, 64.8, b64.east) / 2;
check('lon half-width holds at 64.8°N', Math.abs(lonSpan64 - 1609) < 40, `got ${lonSpan64.toFixed(0)} m`);
const widenRatio = (b64.east - b64.west) / (b40.east - b40.west);
const expectedRatio = Math.cos(40 * Math.PI / 180) / Math.cos(64.8 * Math.PI / 180);
check('degree-width ratio matches cos(lat) exactly',
  Math.abs(widenRatio - expectedRatio) < 0.01,
  `got ${widenRatio.toFixed(3)}, expected ${expectedRatio.toFixed(3)}`);

console.log('\n--- state attribution (river borders are the hard part) ---');
const stateCases = [
  ['Philadelphia', 39.9526, -75.1635, 'PA'],
  ['Camden NJ (across the Delaware)', 39.9259, -75.1196, 'NJ'],
  ['Chester PA (the user\u2019s home area)', 39.8496, -75.3557, 'PA'],
  ['Wilmington DE', 39.7391, -75.5398, 'DE'],
  ['Louisville KY', 38.2527, -85.7585, 'KY'],
  ['Jeffersonville IN (across the Ohio)', 38.2775, -85.7371, 'IN'],
  ['Cincinnati OH', 39.1031, -84.5120, 'OH'],
  ['Covington KY (across the Ohio)', 39.0837, -84.5086, 'KY'],
  ['Wheeling WV', 40.0640, -80.7209, 'WV'],
  ['Steubenville OH', 40.3698, -80.6339, 'OH'],
  ['Kansas City MO', 39.0997, -94.5786, 'MO'],
  ['Kansas City KS', 39.1142, -94.6275, 'KS'],
  ['Memphis TN', 35.1495, -90.0490, 'TN'],
  ['West Memphis AR', 35.1465, -90.1848, 'AR'],
  ['Washington DC', 38.9072, -77.0369, 'DC'],
  ['Arlington VA', 38.8816, -77.0910, 'VA'],
  ['Gettysburg PA', 39.8309, -77.2311, 'PA'],
  ['Honolulu HI', 21.3069, -157.8583, 'HI'],
  ['Anchorage AK', 61.2181, -149.9003, 'AK'],
  ['Austin TX', 30.2672, -97.7431, 'TX'],
  ['mid-Atlantic ocean', 35.0, -50.0, null],
];
for (const [name, lat, lon, want] of stateCases) {
  const got = m.stateFromCoords(lat, lon);
  check(`${name} -> ${want}`, got === want, `got ${got}`);
}

console.log('\n--- erected-year extraction (must not invent a year) ---');
check('reads an explicit erection year',
  m.deriveErectedYear('Erected 1947 by the Pennsylvania Historical Commission') === 1947,
  String(m.deriveErectedYear('Erected 1947 by the Pennsylvania Historical Commission')));
check('reads "dedicated"', m.deriveErectedYear('Dedicated in 1955.') === 1955);
check('does NOT report an event year as the erection year',
  m.deriveErectedYear('Here the Battle of Gettysburg was fought in 1863.') === null,
  String(m.deriveErectedYear('Here the Battle of Gettysburg was fought in 1863.')));
check('no year at all -> null', m.deriveErectedYear('A stone marker.') === null);

console.log('\n--- classification ---');
check('Gettysburg -> Civil War', m.deriveEra('Battle of Gettysburg') === 'Civil War', m.deriveEra('Battle of Gettysburg'));
check('Valley Forge -> Revolutionary War', m.deriveEra('Valley Forge encampment 1777') === 'Revolutionary War', m.deriveEra('Valley Forge encampment 1777'));
check('iron furnace -> Industrial', m.deriveEra('Hopewell iron furnace') === 'Industrial', m.deriveEra('Hopewell iron furnace'));
check('unclassifiable -> null', m.deriveEra('A plaque') === null, String(m.deriveEra('A plaque')));
check('battle -> Events', m.deriveCategory('Battle of Brandywine') === 'Events');
check('birthplace -> People', m.deriveCategory('Birthplace of Benjamin West') === 'People');
// v2 renamed Places to Structures — they are things that were built.
check('church -> Structures', m.deriveCategory('Old Swedes Church') === 'Structures',
  m.deriveCategory('Old Swedes Church'));

console.log('\n--- v2 filter axes (independent, not one flat list) ---');
check('Gettysburg -> Civil War conflict', m.deriveConflict('Battle of Gettysburg 1863') === 'Civil War');
check('Meuse-Argonne -> World War I', m.deriveConflict('killed in the Meuse Argonne campaign') === 'World War I',
  m.deriveConflict('killed in the Meuse Argonne campaign'));
check('Valley Forge -> Revolutionary War', m.deriveConflict('Valley Forge encampment 1777') === 'Revolutionary War');
check('no conflict mentioned -> null', m.deriveConflict('Old Swedes Church, built 1698') === null);

check('1698 -> 1600s', m.deriveDecade('built in 1698') === '1600s', m.deriveDecade('built in 1698'));
check('1863 -> 1800s', m.deriveDecade('the battle of 1863') === '1800s');
check('1944 -> 1900-1950', m.deriveDecade('the landing in 1944') === '1900\u20131950', m.deriveDecade('the landing in 1944'));
check('2011 -> 2000s', m.deriveDecade('dedicated in 2011') === '2000s');
// A 1947 plaque about a 1777 battle belongs to the battle's period.
check('earliest year wins over the erection year',
  m.deriveDecade('Battle fought here in 1777.', 1947) === '1700s',
  m.deriveDecade('Battle fought here in 1777.', 1947));
check('no year at all -> null', m.deriveDecade('A stone marker.') === null);

check('general -> Military role', m.derivePeopleRole('General Elon J. Farnsworth fell here') === 'Military');
check('abolitionist -> Activist', m.derivePeopleRole('a noted abolitionist and reformer') === 'Activist');
check('furnace -> Industrial structure', m.deriveStructureType('Hopewell iron furnace') === 'Industrial');
check('depot -> Transportation', m.deriveStructureType('the railroad depot') === 'Transportation');
check('People always gets a role (falls back to Other)',
  m.deriveSubcategory('People', 'Home of a person') === 'Other');
check('Events takes no sub-filter', m.deriveSubcategory('Events', 'Battle of X') === null);

console.log('\n--- dedupe: same source (identity is the OSM node id) ---');
const mk = (id, lat, lon, desc, name = 'X') => ({
  id, name, lat, lon, description: desc, state: 'PA', era: null, category: null,
  erected_by: null, erected_year: null, source_url: null, image_url: null, sign_color: '#003087',
});

// The regression that cost 31% of the database: distinct monuments in a
// memorial grove sit well inside 50 m and must all survive.
const grove = m.dedupeById([
  mk('osm_1', 40.0000, -75.0000, null, '107th Field Artillery Memorial'),
  mk('osm_2', 40.00022, -75.0000, null, '110th Infantry Memorial'),
  mk('osm_3', 40.00025, -75.00002, null, '109th Infantry Memorial'),
  mk('osm_4', 40.00035, -75.00001, null, 'Bazooka Boogie Monument'),
]);
check('4 distinct monuments 25-40 m apart all survive', grove.markers.length === 4, `got ${grove.markers.length}`);

// The same node arriving from two overlapping download tiles collapses.
const seam = m.dedupeById([
  mk('osm_1', 40.0, -75.0, 'short', 'Same Marker'),
  mk('osm_1', 40.0, -75.0, 'a longer description from the other tile', 'Same Marker'),
]);
check('same node from overlapping tiles collapses to 1', seam.markers.length === 1, `got ${seam.markers.length}`);
check('and keeps the longer description', seam.markers[0].description === 'a longer description from the other tile');

console.log('\n--- dedupe: across sources (spec: 50 m + compatible name) ---');
const same = m.dedupeAcrossSources([
  mk('osm_1', 40.0, -75.0, 'short', 'Brandywine Battlefield'),
  mk('state_pa_9', 40.00027, -75.0, 'a much longer state description', 'Brandywine Battlefield Park'),
]);
check('same marker, two sources, 30 m apart -> 1', same.markers.length === 1, `got ${same.markers.length}`);
check('kept the longer description', same.markers[0].description === 'a much longer state description');
check('preferred the state source name', same.markers[0].name === 'Brandywine Battlefield Park', same.markers[0].name);

const neighbours = m.dedupeAcrossSources([
  mk('osm_1', 40.0, -75.0, null, '107th Field Artillery Memorial'),
  mk('state_pa_9', 40.00022, -75.0, null, '110th Infantry Memorial'),
]);
check('different names 25 m apart stay separate', neighbours.markers.length === 2, `got ${neighbours.markers.length}`);

check('80 m apart is never a match',
  m.isLikelySameMarker(mk('a', 40.0, -75.0, null, 'Same Name'), mk('b', 40.00072, -75.0, null, 'Same Name')) === false);
check('identical name within 50 m matches',
  m.isLikelySameMarker(mk('a', 40.0, -75.0, null, 'Same Name'), mk('b', 40.0002, -75.0, null, 'Same Name')) === true);
check('generic words alone do not manufacture a match',
  m.isLikelySameMarker(
    mk('a', 40.0, -75.0, null, 'Lincoln Historical Marker'),
    mk('b', 40.0002, -75.0, null, 'Washington Historical Marker'),
  ) === false);

// Cross-source matching must still work across a spatial-hash cell boundary.
const seamPair = m.dedupeAcrossSources([
  mk('osm_1', 40.0009995, -75.0, null, 'Valley Forge Encampment'),
  mk('state_pa_2', 40.0010005, -75.0, 'longer', 'Valley Forge Encampment'),
]);
check('matches across a grid cell edge', seamPair.markers.length === 1, `got ${seamPair.markers.length}`);

console.log('\n--- merge rules ---');
const osm = { ...mk('osm_1', 40, -75, 'short osm text'), source_url: 'https://hmdb.org/x', erected_by: 'PHMC' };
const st = { ...mk('state_pa_9', 40, -75, 'a considerably longer state description'), name: 'Official State Name', erected_year: 1947 };
const merged = m.mergeMarkers(osm, st);
check('prefers state name', merged.name === 'Official State Name', merged.name);
check('keeps longer description', merged.description === 'a considerably longer state description');
check('carries OSM source_url across', merged.source_url === 'https://hmdb.org/x', String(merged.source_url));
check('carries OSM erected_by across', merged.erected_by === 'PHMC', String(merged.erected_by));
check('carries state erected_year across', merged.erected_year === 1947, String(merged.erected_year));

console.log('\n--- voice command matching ---');
const cases = [
  ['tell me more about that', 'more_info'], ['more info', 'more_info'],
  ['navigate here please', 'navigate'], ['take me there', 'navigate'],
  ['skip', 'skip'], ['next', 'skip'],
  ['stop reading', 'pause'], ['pause', 'pause'],
  ['save it', 'save'], ['bookmark', 'save'],
  ['what is the weather', null],
];
for (const [utt, want] of cases) {
  check(`"${utt}" -> ${want}`, m.matchCommand(utt) === want, `got ${m.matchCommand(utt)}`);
}

console.log('\n--- category filter (unclassified markers must still alert) ---');
const enabled = ['People', 'Civil War'];
check('unclassified passes', m.passesCategoryFilter(mk('a',0,0,null), enabled) === true);
check('matching era passes', m.passesCategoryFilter({ ...mk('a',0,0,null), era: 'Civil War' }, enabled) === true);
check('non-matching era filtered', m.passesCategoryFilter({ ...mk('a',0,0,null), era: 'Colonial' }, enabled) === false);
check('matching category passes', m.passesCategoryFilter({ ...mk('a',0,0,null), category: 'People' }, enabled) === true);

console.log('\n--- point in polygon (exclusion zones) ---');
const square = [[39.9, -75.2], [39.9, -75.0], [40.1, -75.0], [40.1, -75.2]];
check('inside', m.pointInPolygon(40.0, -75.1, square) === true);
check('outside', m.pointInPolygon(41.0, -75.1, square) === false);

console.log('\n--- inscription continuation tags (the "truncated text" bug) ---');
const split = {
  inscription: 'PRESSTON Pressed Steel Car Company provided housing. The evictions led to ...',
  inscription_1: 'the August 22 Uprising where at least 11 people died.',
};
const joined = m.joinNumberedTags(split, 'inscription');
check('continuation is appended', joined.includes('August 22 Uprising'), joined);
check('no dangling ellipsis at the seam', !/\.\.\.|…/.test(joined), joined);
check('longer than the first tag alone', joined.length > split.inscription.length);
check('missing continuation is fine', m.joinNumberedTags({ inscription: 'Solo.' }, 'inscription') === 'Solo.');
check('absent tag returns null', m.joinNumberedTags({}, 'inscription') === null);
// A gap must stop the walk rather than skipping over it.
check('stops at a gap', !m.joinNumberedTags({ inscription: 'a', inscription_2: 'c' }, 'inscription').includes('c'));

console.log('\n--- titles for markers OSM never named (the "dropped marker" bug) ---');
check('all-caps heading becomes the title',
  m.synthesizeName({}, 'PRESSTON Pressed Steel Car Company provided worker housing.') === 'Presston',
  m.synthesizeName({}, 'PRESSTON Pressed Steel Car Company provided worker housing.'));
check('multi-word caps heading',
  m.synthesizeName({}, 'CAMP CURTIN Established 1861 as a Union training camp.') === 'Camp Curtin',
  m.synthesizeName({}, 'CAMP CURTIN Established 1861 as a Union training camp.'));
check('an explicit OSM name always wins',
  m.synthesizeName({ name: 'Real Name' }, 'PRESSTON something else') === 'Real Name');
check('prose with no heading is clipped and marked',
  m.synthesizeName({}, 'Dedicated to all those who have faithfully volunteered their services to this community.').endsWith('…'));
check('no name and no text yields null', m.synthesizeName({}, null) === null);
check('an entirely capitalised sentence is not treated as a heading',
  !/^[A-Z][a-z]+ [A-Z][a-z]+$/.test(m.synthesizeName({}, 'THIS ENTIRE SIGN IS SET IN CAPITAL LETTERS THROUGHOUT') ?? ''));

console.log('\n--- HMDB linking (never a web search) ---');
check('extracts an id from an m.asp URL', m.hmdbIdFromUrl('https://www.hmdb.org/m.asp?m=12345') === '12345');
check('ignores an unrelated URL', m.hmdbIdFromUrl('https://example.com/x') === null);
check('handles no URL', m.hmdbIdFromUrl(undefined) === null);
const exact = m.moreInfoUrl({ name: 'X', state: 'PA', hmdb_id: '98765' });
check('known HMDB id -> canonical marker URL', exact.url === 'https://www.hmdb.org/m.asp?m=98765', exact.url);
check('known id is flagged exact', exact.exact === true);
const official = m.moreInfoUrl({ name: 'X', state: 'PA', source_url: 'https://phmc.pa.gov/marker/7' });
check('falls back to the official source page', official.url === 'https://phmc.pa.gov/marker/7');
const search = m.moreInfoUrl({ name: 'Presston Veterans Memorial', state: 'PA' });
check('last resort is an HMDB search, not Google',
  search.url.startsWith('https://www.hmdb.org/results.asp'), search.url);
check('search result is flagged inexact', search.exact === false);
for (const link of [exact.url, official.url, search.url]) {
  check(`${link.slice(0, 34)}… is not a web search`, !/google\.com\/search|bing\.com|duckduckgo/.test(link));
}

console.log('\n--- image URLs must be https (Android blocks cleartext) ---');
const httpNode = { type: 'node', id: 1, lat: 40, lon: -75, tags: { name: 'X', image: 'http://example.com/a.jpg' } };
check('http image tag is upgraded',
  m.normalizeOsmNode(httpNode).image_url === 'https://example.com/a.jpg',
  m.normalizeOsmNode(httpNode).image_url);
const commonsNode = { type: 'node', id: 2, lat: 40, lon: -75, tags: { name: 'Y', wikimedia_commons: 'File:A B.jpg' } };
const cu = m.normalizeOsmNode(commonsNode).image_url;
check('commons file resolves to an https image URL', cu.startsWith('https://') && cu.includes('width=800'), cu);
check('no image tag stays null', m.normalizeOsmNode({ type:'node', id:3, lat:40, lon:-75, tags:{ name:'Z' } }).image_url === null);

console.log('\n--- notification body ---');
check('first sentence extracted',
  m.firstSentence('Here lies the fort. It was built in 1750. More text.') === 'Here lies the fort.',
  m.firstSentence('Here lies the fort. It was built in 1750. More text.'));
check('null description handled', typeof m.firstSentence(null) === 'string');

console.log('\n--- Texas open data: UTM inverse, CSV parsing, row normalization ---');
// Zone 31 central meridian is 3E: its false easting on the equator is (0, 3E).
const zero = m.utmToLatLon(31, 500000, 0);
check('equator at a zone central meridian -> (0, central meridian)',
  zero !== null && Math.abs(zero.lat) < 1e-6 && Math.abs(zero.lon - 3) < 1e-6,
  JSON.stringify(zero));
// 1003 Rio Grande St, Austin: UTM 14 620382E 3349770N -> ~30.2736, -97.7484
const austin = m.utmToLatLon(14, 620382, 3349770);
check('Austin marker UTM inverts to its street address',
  austin !== null && Math.abs(austin.lat - 30.2736) < 0.005 && Math.abs(austin.lon + 97.7484) < 0.005,
  JSON.stringify(austin));
check('UTM without a usable zone is null', m.utmToLatLon(NaN, 620382, 3349770) === null);

const csv = m.parseCsv('MarkerNum,Title,MarkerText\r\n1,"Sampson, George W. Home","Line one\r\nline two, with comma"\r\n');
check('CSV splits rows and unquotes fields',
  csv.length === 2 && csv[0][1] === 'Title' && csv[1][1] === 'Sampson, George W. Home',
  JSON.stringify(csv));
check('CSV keeps newlines inside quoted inscription text',
  csv[1][2] === 'Line one\nline two, with comma', JSON.stringify(csv[1][2]));

const txHeader = ['MarkerNum', 'Title', 'MarkerText', 'Year', 'Utm_Zone', 'Utm_East', 'Utm_North'];
const txRow = m.txRowToMarker(['2162', 'George W. Sampson Home', 'Built 1877 by Charles Holman.', '1982', '14', '620382', '3349770'], txHeader);
check('TX row becomes a marker with state and inscription',
  txRow !== null && txRow.state === 'TX' && txRow.description === 'Built 1877 by Charles Holman.' &&
  txRow.erected_year === 1982 && txRow.erected_by === 'Texas Historical Commission',
  JSON.stringify(txRow && { state: txRow.state, id: txRow.id }));
check('TX marker id carries the state_ prefix', txRow !== null && txRow.id === 'state_tx_2162', txRow && txRow.id);
const noText = m.txRowToMarker(['5', 'Blank Marker', '', '', '14', '620382', '3349770'], txHeader);
check('marker without inscription keeps description null',
  noText !== null && noText.description === null && noText.inscription_source === null);
const noPos = m.txRowToMarker(['6', 'No Coords', 'text', '1900', '', '', ''], txHeader);
check('marker without coordinates is dropped, not guessed', noPos === null);
// The Comfort row with the impossible northing (inverts to ~48 N, in Canada).
const canada = m.txRowToMarker(['999', 'Comfort Community Theatre', 'text', '1990', '14', '508897', '5315357'], txHeader);
check('implausible UTM row outside Texas is dropped', canada === null);
const border = m.txRowToMarker(['7', 'Brownsville Marker', 'text', '1990', '14', '610000', '2863000'], txHeader);
check('real border marker inside the envelope survives',
  border !== null && border.lat > 25.5 && border.lat < 36.9,
  JSON.stringify(border && border.lat));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
