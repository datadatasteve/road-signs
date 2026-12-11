/**
 * Replicates fetchTxMarkers exactly as the device runs it: live POST →
 * unzip → FIRST KEY → parse → txRowToMarker. Bundled with esbuild so the
 * app's own parser (with @/ aliases and expo stubs) runs unmodified.
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { unzipSync, strFromU8 } from 'fflate';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const stub = path.join(here, 'native-stubs.js');
const out = path.join(root, 'node_modules', '.cache', 'waymark-smoke-tx.mjs');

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

const { txRowToMarker, parseCsv } = await import(`file://${out}`);

const res = await fetch('https://atlas.thc.texas.gov/Data/GetDataDownloadByCountyAndCollection', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({
    counties: JSON.stringify(Array.from({ length: 254 }, (_, i) => String(i + 1))),
    collections: '[104]',
    fileType: 'CSV',
  }).toString(),
});
console.log('status:', res.status);
const entries = unzipSync(new Uint8Array(await res.arrayBuffer()));
const names = Object.keys(entries);
console.log('files in zip:', names.length, '|', names.join(', '));

const text = strFromU8(entries[names[0]]);
const rows = parseCsv(text);
const header = rows[0];
console.log('rows:', rows.length - 1);

let withText = 0;
let sampson = null;
const titleIdx = header.indexOf('Title');
const textIdx = header.indexOf('MarkerText');
for (const cells of rows.slice(1)) {
  if (textIdx >= 0 && (cells[textIdx] ?? '').trim()) withText++;
  if ((cells[titleIdx] ?? '').includes('Sampson Home')) sampson = cells;
}
console.log('with inscription text:', withText);

if (sampson) {
  const m = txRowToMarker(sampson, header);
  console.log('Sampson →', m ? {
    id: m.id,
    name: m.name,
    lat: +m.lat.toFixed(5),
    lon: +m.lon.toFixed(5),
    erected_by: m.erected_by,
    erected_year: m.erected_year,
    inscription_source: m.inscription_source,
    description: m.description ? m.description.slice(0, 80) + '…' : null,
  } : 'null (row rejected!)');
} else {
  console.log('Sampson row NOT FOUND in parsed CSV');
}