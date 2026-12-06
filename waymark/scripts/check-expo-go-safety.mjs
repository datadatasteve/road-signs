/**
 * Guards the Expo Go crash class.
 *
 * Some native modules throw *while being imported* inside Expo Go. A static
 * import of one in any module that a route reaches takes the whole route down,
 * and expo-router then reports every screen as "missing the required default
 * export" before dying on a null ErrorBoundary. The stack trace points at the
 * import line, which is easy to misread as a notifications problem rather than
 * an app-wide crash.
 *
 * Two checks:
 *   1. static  — no source file may statically import a hostile module.
 *   2. runtime — importing the services that wrap them must not throw, even
 *                when the underlying module throws on import.
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

/** Modules that throw on import where they aren't supported. */
const HOSTILE = ['expo-notifications', 'expo-speech-recognition'];

const SOURCE_DIRS = ['app', 'components', 'services', 'hooks', 'constants'];

let failures = 0;
const fail = (msg) => {
  failures++;
  console.log(`  FAIL ${msg}`);
};
const ok = (msg) => console.log(`  ok   ${msg}`);

console.log('--- static: no top-level imports of Expo Go hostile modules ---');

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const files = SOURCE_DIRS.flatMap((d) => walk(path.join(root, d)));

for (const mod of HOSTILE) {
  const offenders = [];
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    for (const [i, line] of src.split('\n').entries()) {
      // `import type ...` and `typeof import(...)` are erased at compile time,
      // and a require() inside a function body is lazy — neither can throw at
      // module scope. Only a real static import is a problem.
      if (!new RegExp(`from ['"]${mod}['"]`).test(line)) continue;
      if (/^\s*import\s+type\b/.test(line)) continue;
      if (/typeof import\(/.test(line)) continue;
      if (/^\s*import\b/.test(line)) {
        offenders.push(`${path.relative(root, file)}:${i + 1}`);
      }
    }
  }
  if (offenders.length) fail(`${mod} statically imported at ${offenders.join(', ')}`);
  else ok(`${mod} is never statically imported`);
}

console.log('\n--- runtime: services survive a module that throws on import ---');

const out = path.join(root, 'node_modules', '.cache', 'waymark-expo-go-check.mjs');
const entry = path.join(root, 'node_modules', '.cache', 'waymark-expo-go-entry.ts');
fs.mkdirSync(path.dirname(entry), { recursive: true });

// Import the services a route reaches, exactly as app/_layout.tsx does.
fs.writeFileSync(
  entry,
  `import * as notifications from '${path.join(root, 'services/notifications.ts')}';
import * as proximity from '${path.join(root, 'services/proximity.ts')}';
export { notifications, proximity };
`,
);

const stub = path.join(here, 'native-stubs.js');
const hostile = path.join(here, 'expo-go-hostile-stub.js');

buildSync({
  entryPoints: [entry],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: out,
  logLevel: 'error',
  tsconfig: path.join(root, 'tsconfig.json'),
  alias: {
    'expo-notifications': hostile, // throws on import, like Expo Go
    'expo-sqlite': stub, 'expo-location': stub, 'expo-task-manager': stub,
    'expo-constants': stub, 'react-native': stub, 'expo-web-browser': stub,
    'expo-speech': stub, 'expo-speech-recognition': hostile,
  },
});

try {
  const mod = await import(`file://${out}`);
  ok('services/notifications.ts imports without throwing');
  ok('services/proximity.ts imports without throwing');

  // And the no-op paths must stay silent rather than surfacing the throw.
  await mod.notifications.configureNotifications(false);
  ok('configureNotifications() is a silent no-op');

  const granted = await mod.notifications.requestNotificationPermission();
  if (granted === false) ok('requestNotificationPermission() returns false, not a throw');
  else fail(`requestNotificationPermission() returned ${granted}`);

  const unsub = mod.notifications.addNotificationResponseListener(() => {});
  unsub();
  ok('addNotificationResponseListener() returns a safe unsubscribe');

  await mod.notifications.notifyMarkerNearby(
    { id: 'osm_1', name: 'Test', lat: 40, lon: -75, description: 'A marker.' },
    1.0,
    false,
  );
  ok('notifyMarkerNearby() swallows the failure');

  const reason = mod.notifications.notificationsUnavailableReason();
  if (typeof reason === 'string' && reason.length > 0) {
    ok('notificationsUnavailableReason() explains why to the user');
  } else {
    fail(`notificationsUnavailableReason() returned ${JSON.stringify(reason)}`);
  }
} catch (err) {
  fail(`importing the services threw: ${err.message.split('\n')[0]}`);
}

console.log(failures === 0 ? '\nExpo Go safety: OK' : `\nExpo Go safety: ${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
