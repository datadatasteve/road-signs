# Waymark

Offline-first Android app that detects nearby US historical roadside markers by GPS, reads them
aloud, and takes voice commands while you drive.

Built to [`waymark-buildspec.md`](../Claude%20outputs/waymark-buildspec.md). Everything below that
differs from that spec is listed under **Where this differs from the spec**.

---

## Running it

```bash
cd waymark && npm install
```

```bash
npm start
```

Scan the QR code with **Expo Go** on your Galaxy. First launch downloads the national marker
database (see *First launch* below); after that the app needs no signal.

Other commands:

| Command | What it does |
|---|---|
| `npm start` | Dev server for Expo Go |
| `npm run verify` | 72 logic tests + the Expo Go import-safety guard |
| `npm run check:expo-go` | Just the import-safety guard |
| `npm run typecheck` | TypeScript, strict mode |
| `npm run build:dev` | EAS development-build APK (unlocks voice + background alerts) |
| `npm run build:apk` | EAS standalone APK — this is the road-trip build |

---

## Expo Go vs. a real build

Two features are native code that **Expo Go cannot load**, no matter what:

| Feature | Expo Go | Dev build / APK |
|---|---|---|
| Map, search, saved, marker detail, read-aloud | ✅ | ✅ |
| On-screen proximity alerts (app open) | ✅ | ✅ |
| **Push notifications** | ❌ removed from Expo Go in SDK 53 | ✅ |
| **Voice commands** | ❌ falls back to tap buttons | ✅ |
| **Alerts with the screen off** | ❌ only while app is open | ✅ |

The app detects all three itself and says so on the Settings screen — it never silently does
nothing. Use Expo Go to check the UI now; **build the APK before the road trip**, or you'll get no
alerts with your phone locked in a mount.

Expo Go also has to match the SDK: this project is on SDK 57, which needs **Expo Go 57.x**. If you
see *"Project is incompatible with this version of Expo Go"*, update Expo Go from the Play Store.

### The import-time crash class

`expo-notifications` and `expo-speech-recognition` throw **while being imported** where they aren't
supported. A static `import` of either in any module a route reaches takes that whole route down,
and expo-router then reports *every* screen as "missing the required default export" before dying on
a null `ErrorBoundary` — a wall of errors whose stack trace points at one import line.

Both are therefore loaded lazily behind `try/catch`, never statically imported, and
`npm run check:expo-go` enforces that: it greps for static imports and then re-imports the services
with a module rigged to throw on import, asserting nothing propagates. Anything at module scope in
`services/` must stay this defensive — that code runs before any screen mounts.

```bash
npx eas-cli build -p android --profile preview
```

### One thing the APK needs: a Google Maps Android key

`react-native-maps` renders through the Google Maps Android SDK, which needs an API key to
initialise in a standalone build. Expo Go supplies its own key, which is why this only bites at
APK time.

Google requires a billing account on file to issue a key; personal-use map loads stay within the
free tier (set a budget alert as a safety net). Get one at
[console.cloud.google.com](https://console.cloud.google.com) → enable **Maps SDK for Android** →
Credentials → create an API key.

**The key is a secret and is never committed.** [`app.config.js`](app.config.js) injects it from
the environment at config-evaluation time; `app.json` stays secret-free, and the `android.config`
block is filtered out of the public runtime config:

- **Local** (`expo start`, `expo prebuild`, local builds): copy `.env.example` to `.env.local`
  (gitignored) and paste the key. The Expo CLI loads `.env` files automatically.
- **EAS cloud builds** (`.env.local` never reaches EAS's servers): store it in Expo Services —
  `eas env:set --name GOOGLE_MAPS_API_KEY --value <key> --environment preview --visibility secret`
  — and the `preview` profile in `eas.json` already declares `"environment": "preview"`.

If you'd rather never have a card on file, `@maplibre/maplibre-react-native` is a drop-in-ish
replacement that needs no key at all — but it doesn't run in Expo Go either, so you'd lose the
quick preview loop. Worth switching before the Play Store, not before the trip.

---

## First launch

The app opens on a progress screen and pulls every US historical marker from the OpenStreetMap
Overpass API in 17 regional chunks. Expect several minutes on WiFi.

It's built to survive a bad download: a region that fails every mirror is skipped and retried on the
weekly refresh rather than restarting the whole import, and you can tap **Continue** as soon as
enough markers have landed to be useful. Re-run it any time from **Settings → Download / update
data**.

**What the data is actually like.** Measured against real Overpass responses for Pennsylvania and
Delaware (1,835 markers):

| Field | Coverage |
|---|---|
| Name + coordinates | 100% |
| Inscription text | 18.5% |
| Era | 16.3% |
| Category | 14.7% |
| Erected year | 3.4% |
| Source link | 3.9% |

So roughly four in five markers have a location and a name but no text to read aloud. That is what
OpenStreetMap contains, not a bug in the import — and it's exactly the gap the state databases in
your notes would fill. The pipeline is ready for them: see `importFromSecondarySource` in
[`services/dataSync.ts`](services/dataSync.ts) — map a state's CSV/JSON to `NormalizedMarker` and
call it, and dedupe/merge against the OSM records happens automatically.

---

## How it's put together

```
app/                      expo-router file routes
  (tabs)/index.tsx        Map — Screens 0, 1, 3 and 4 depending on state
  (tabs)/explore.tsx      Screen 2 — search, filter, sort
  (tabs)/saved.tsx        Bookmarks
  (tabs)/settings/        Settings overview + Screen 6 (alerts)
  marker/[id].tsx         Screen 5 — full detail with the rendered sign
  setup.tsx               First-launch import
  onboarding.tsx          Permission ladder

services/                 No UI. Each owns one concern.
  database.ts             SQLite schema, queries, geo helpers
  dataSync.ts             Overpass fetch → normalize → dedupe → insert
  location.ts             GPS, background task registration, Expo Go detection
  proximity.ts            Bounding-box query, alert rules, background task body
  tts.ts                  expo-speech behind a queue
  voice.ts                One-shot mic sessions with guaranteed fallback
  notifications.ts        Channel, actions, alert delivery
  navigation.ts           Google Maps / Waze deep links, in-app browser

components/               map/ · driving/ · ui/
hooks/                    useNearbyMarkers · useAlertSettings · useVoiceCommand · useTheme
constants/                design tokens · state colors · state boundaries · categories
assets/data/              stateBoundaries.json — 249 KB of offline state outlines
scripts/                  npm run verify
```

### Things worth knowing before you change something

**Boot can't block forever.** `app/_layout.tsx` waits on fonts and SQLite, but with a 6-second
deadline and a visible boot screen rather than a `null` render. A `null` render there is a trap: the
native splash never hides, so a stalled dependency looks exactly like a crash and logs nothing.
Past the deadline the app starts regardless — fonts fall back to the system face and swap in when
they arrive, and a failed database says so in a banner. Boot progress is logged with a `[waymark]`
prefix so a stall names its own cause.

**The alert is latched, not derived.** Raising an alert records it as "already alerted", which is
what stops the background task double-notifying — but that also makes the proximity query stop
returning it. A banner derived straight from the query therefore deletes itself on the next GPS
update, about five seconds later at highway speed, mid-sentence. `app/(tabs)/index.tsx` holds the
active alert in state until you act on it or drive past it.

**Dedupe by ID within a source, by name across sources.** The spec's 50 m rule is for reconciling
OSM against a state database. Applying it *within* the OSM import collapsed 31% of the database when
measured — memorial groves and battlefields pack dozens of distinct monuments inside 50 m, so
Gettysburg and Valley Forge were the worst hit. Same-source identity is the OSM node id;
cross-source matching requires 50 m *and* a compatible name.

**State comes from real polygons, not bounding boxes.** Boxes put Philadelphia in New Jersey and
Cincinnati in Kentucky — river borders are exactly where markers cluster. Asking Overpass
(`area["ISO3166-2"="US-PA"]`) is exact but took three minutes for one state, so the boundaries ship
in `assets/data/stateBoundaries.json` instead: ~2 µs per lookup, no network.

**Unclassified markers still alert.** Era and category are keyword-derived from text OSM usually
doesn't have. Filtering strictly on them would silently hide most of the map, so a marker with no
classification passes every filter.

**The mic is never open on its own.** It opens once, for five seconds, after TTS finishes reading —
and a timer resolves that session no matter what the native layer does. Tap buttons appear on any
outcome that isn't a clean match.

---

## V2 changes

### Data sources — and why HMDB isn't one of them yet

HMDB was meant to become the primary source. It can't be, for a reason worth
recording: **hmdb.org sits behind a Cloudflare bot challenge.** Its `robots.txt`
says `Disallow:` (crawling permitted, 0.1s crawl-delay), but the site *also*
returns **HTTP 403 "Just a moment…"** to every automated request — homepage,
`sitemap.asp`, and every `m.asp` marker page alike. Getting past that means
defeating a bot challenge, so the import-time scrape is off the table.

What's built instead:

| Source | Gives | Reach |
|---|---|---|
| OpenStreetMap Overpass | coordinates, names, inscriptions | the backbone, all 50 states |
| Wikidata (`P7883`) | verified HMDB ids + Commons photographs | 413 markers, 335 with photos |
| HMDB | deep links only — exact where the id is known, search otherwise | every marker |

HMDB links open in the Custom Tab, which is a real browser session and clears
Cloudflare normally. **"More Info" never opens a web search** — that was the
single biggest source of distrust in v1's content.

The remaining route to full HMDB inscriptions and photos is a bulk data
agreement (their own option 1). `importFromSecondarySource` in
[`services/dataSync.ts`](services/dataSync.ts) is ready for it: map their export
to `NormalizedMarker` and call it.

### The "fabricated inscription" report

Nothing was generated. The site in question has two separate plaques:

- OSM `5071609953` — **"Presston Veterans Memorial"**, with its own correct
  veterans inscription.
- OSM `5071609954` — **unnamed**, carrying the Pressed Steel Car Company text
  that HMDB documents.

v1 **discarded every unnamed node**, so the second plaque never entered the
database — which made the first look like it had invented its text. Two real
bugs behind it, both fixed:

1. **Unnamed markers were dropped.** Around a third of a state's historic nodes
   carry no `name` tag. They now get a title derived from the inscription's own
   leading capitals — "PRESSTON Pressed Steel Car Company provided…" becomes
   *Presston* — flagged with `name_synthesized` so the UI can say the title was
   derived rather than transcribed.
2. **Inscriptions were truncated.** OSM splits long text across `inscription`,
   `inscription_1`, `inscription_2`. v1 read only the first, so that plaque
   ended mid-sentence at *"The evictions led to …"* — which reads exactly like
   invented text. Joined now: 477 characters instead of 254.

Every inscription also carries an `inscription_source`, shown on the detail
screen. After v1, provenance needs to be visible rather than asserted.

### The blank map

v1 drew the base map from OSM raster tiles via `UrlTile` with `mapType="none"`.
All three layers were tile-based, which is why all three failed together — tile
overlays are unreliable under the New Architecture in react-native-maps 1.27,
and OSM's tile policy blocks clients it can't identify.

All three layers are now **native Google map types** (`standard` / `hybrid` /
`terrain`), so nothing is fetched from a tile server. The warm near-black look
comes from a style JSON in [`constants/mapStyle.ts`](constants/mapStyle.ts)
instead of from the tiles themselves.

The map also no longer opens on a fixed point in southeastern Pennsylvania.
It starts at a continental view — obviously not a location claim — and snaps to
the real fix the moment it arrives.

### Driving mode vs. browsing — the TTS loop

v1 had no such distinction, which is what created the endless read-aloud:
proximity alerts fired whenever the app was open, so standing still in a
marker-dense town meant constant unprompted speech, and dismissing one alert
immediately latched the next.

[`hooks/useDrivingMode.ts`](hooks/useDrivingMode.ts) now separates them:

- **Driving** — inferred from GPS speed (>11 mph, with a 90-second grace period
  so a red light doesn't silence the next marker), always overridable by hand
  from the pill on the map. Only here do alerts raise and read themselves aloud.
- **Browsing** — tapping a pin opens its sheet **in silence**. Audio starts only
  when the user presses **Listen**.

Dismissal was rebuilt too: dismissed markers go into a *set* (v1 tracked only
the last one), every alert carries an always-visible **Stop**, and a 45-second
quiet window after any dismissal stops "skip" chaining into the next marker.

### Explore

Filters are now independent axes rather than one flat list — Type (People /
Structures / Events) with sub-filters, Period by century band, Conflict, and
State. Sorts are Distance / A–Z / Oldest / Newest; era is a filter now, not a
sort. Results are bounded by a real **distance filter** defaulting to 25 miles,
so "15 markers nearby" can no longer include one 82 miles away, and pages load
40 at a time. Tapping a result expands it in place with the inscription and a
photo — leaving the app is a choice, not the only way to read a sign.

### Elsewhere

- Notification and sound toggles are always settable. Disabling them because
  *this build* can't deliver a notification is what read as "toggles are broken".
- Driving alert distances: 0.25 / 0.5 / 1 / 2 / 5 / 10 mi, plus a custom field.
- Gallery dots are gone; a marker with no photo shows the rendered sign graphic.
- The Saved tab has a map view scoped to saved markers; the main Map tab stays
  unfiltered.
- Photo URLs are forced to https — Wikidata returns Commons links over plain
  http, and Android blocks cleartext, so every photo would have failed silently.

### Still open

- **Full HMDB inscriptions and photographs** — needs the bulk data agreement.
- **State marker databases.** Several are on ArcGIS with real APIs (Texas has
  16,034 records), but the ones sampled carry coordinates and names without
  inscription text. Worth surveying per state before building importers.
- **"Back" exiting to Expo Go** — expected to be an Expo Go artifact; needs
  confirming on the APK.

---

## Where this differs from the spec

Six deviations, all deliberate:

1. **Voice library.** Spec named `@react-native-voice/voice`; that package is from 2022 and predates
   React Native's New Architecture, which SDK 57 requires — it would fail in a dev build. Using
   `expo-speech-recognition@57.0.0` instead: same Android `SpeechRecognizer` engine, still free, also
   supports on-device recognition. Same interface behind `services/voice.ts`.

2. **`expo-background-task`** replaces the deprecated `expo-background-fetch`. Background *location*
   — the mechanism that actually drives screen-off alerts — is `expo-location` + `expo-task-manager`
   as specified.

3. **Dedupe rule scoped to cross-source only**, as described above. Applying it within a single
   source destroyed 31% of real markers.

4. **State attribution by polygon** rather than the reverse geocode the spec left open. Free,
   offline, and correct at river borders.

5. **Business context pins.** The spec wants tiny dots for surrounding POIs. There is no POI dataset
   on the phone, and fetching one would break offline-first and cost data. The dots instead show
   *marker* density: when a view holds more than 90 markers, the overflow renders as context dots
   rather than full pins. Same visual texture, real information, no network.

6. **Draw-on-map exclusion zones are a stub**, which the spec permits for v1. Zip and city zones are
   fully implemented, and the polygon storage and point-in-polygon test are already there — only the
   drawing UI is missing.

Also worth flagging: the spec references a mockup at `/tmp/waymark-v2.html`, which isn't on this
machine. The UI was built from the design tokens in the spec's Design System section. If you still
have that file, the visuals are worth reconciling against it.

Out of scope for v1, per the spec: image gallery, in-app routing, accounts, ratings, "Hey Waymark",
explorer mode, trail modes, offline speech recognition, iOS.

---

## Before the Play Store

- **OSM tile policy.** `tile.openstreetmap.org` has a usage policy that a published app is expected
  to respect. Fine for personal use; self-host or use a paid tile CDN before a wide launch.
- **Attribution.** Marker data is © OpenStreetMap contributors under ODbL, credited in Settings.
- Background location requires a Play Store review justification and a demo video.

## License

Marker data © OpenStreetMap contributors (ODbL). State boundaries derived from US Census
cartographic files (public domain). Fonts: Cormorant Garamond and DM Sans, SIL Open Font License.
