# Waymark — Build Specification

## Project Summary

Waymark is an offline-first mobile app that detects nearby US historical roadside markers via GPS, reads their descriptions aloud using TTS, and accepts voice commands while driving. Android-first (Samsung Galaxy), iOS later, eventually Play Store.

**Testing path:** Expo Go on-device → APK build → Play Store  
**Budget:** Free/zero-cost services only  
**Data coverage:** All 50 US states at launch

---

## Tech Stack

| Concern | Package | Notes |
|---|---|---|
| Framework | React Native + Expo SDK 51+ | Not bare workflow |
| Navigation | expo-router | File-based routing |
| Database | expo-sqlite | Offline-first; pre-bundled marker data |
| GPS | expo-location | Foreground + background |
| Background tasks | expo-task-manager + expo-background-fetch | Proximity detection when screen off |
| Push notifications | expo-notifications | Alerts when app is closed |
| TTS | expo-speech | Uses device's built-in engine; free |
| Voice recognition | @react-native-voice/voice | Device's built-in engine (Google on Android); requires internet |
| Maps | react-native-maps | OpenStreetMap tiles; no API key needed |
| In-app browser | expo-web-browser | "More Info" links stay in-app |
| HTTP | fetch (built-in) | Overpass API calls on first launch |

**No paid APIs.** Navigation links out to Google Maps or Waze rather than using a routing API.

---

## Data Pipeline

### Primary Source: OpenStreetMap Overpass API

Free, no key required. Query for US historical markers:

```
[out:json][timeout:60];
(
  node["historic"="memorial"](country:US);
  node["historic"="monument"](country:US);
  node["historic"="marker"](country:US);
  node["tourism"="attraction"]["historic"](country:US);
);
out body;
```

Relevant OSM tags to extract per node:
- `lat`, `lon` — coordinates (required)
- `name` — marker title
- `description` or `inscription` — body text
- `historic` — category
- `operator` — erecting organization (e.g., PHMC)
- `website` — link to more info (HMDB or state source)
- `state` (or derive from coordinates via reverse geocode at import time)

Expected volume: ~40,000–60,000 nodes in the US.

### Secondary Sources: State Databases

User has identified state-specific historical marker databases for several states. These may have richer descriptions, images, and GPS coordinates not in OSM. Import pipeline should:

1. Download state data (JSON or CSV, varies by state)
2. Normalize to common schema (see below)
3. Deduplicate against OSM records by proximity

### Deduplication Rule

Two records are the same marker if their coordinates are within **50 meters** of each other. When a duplicate is found:
- Keep the record with the longer description
- Merge any unique fields (e.g., image URLs from state source, HMDB link from OSM)
- Prefer state source for `name` if available

### Database Schema (SQLite)

```sql
CREATE TABLE markers (
  id          TEXT PRIMARY KEY,   -- "osm_<node_id>" or "state_<state>_<id>"
  name        TEXT NOT NULL,
  lat         REAL NOT NULL,
  lon         REAL NOT NULL,
  description TEXT,
  state       TEXT,               -- two-letter abbreviation: "PA", "KY"
  era         TEXT,               -- "Colonial", "Revolutionary War", "Civil War", "Industrial", "Modern"
  category    TEXT,               -- "People", "Places", "Events"
  erected_by  TEXT,
  erected_year INTEGER,
  source_url  TEXT,               -- link to HMDB or state page (in-app webview)
  image_url   TEXT,               -- future use; null in v1
  sign_color  TEXT DEFAULT 'blue' -- state marker color: "blue", "black", "green" etc.
);

CREATE INDEX idx_markers_coords ON markers(lat, lon);
CREATE INDEX idx_markers_state  ON markers(state);

CREATE TABLE saved_markers (
  marker_id TEXT PRIMARY KEY REFERENCES markers(id),
  saved_at  INTEGER NOT NULL     -- Unix timestamp
);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);
-- Default settings rows:
-- alert_distance_driving = "1"    (miles)
-- alert_distance_walking = "500"  (feet)
-- notifications_enabled  = "true"
-- sound_enabled          = "false"
-- categories_enabled     = '["People","Places","Events","Colonial","Revolutionary War","Civil War","Industrial","Modern"]'

CREATE TABLE exclusion_zones (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  type    TEXT NOT NULL,    -- "zip", "city", "polygon"
  value   TEXT NOT NULL,    -- zip code string, city name, or JSON polygon coords
  label   TEXT              -- user-visible label, e.g. "Home — Chester, PA"
);
```

### First-Launch Flow

1. App opens → check if `markers` table is populated
2. If empty: show "Downloading marker data…" progress screen
3. Fetch Overpass API in chunks by US bounding box regions (split into ~10 tiles to avoid timeout)
4. Insert into SQLite, run dedup pass
5. Store `last_updated` timestamp in `settings`
6. Background refresh: once per week on WiFi, silent

---

## Screen Inventory

Seven screens total. All screens share the bottom nav (Map / Explore / Saved / Settings) with a **1.5px gold keyline** on top of the nav bar (`border-top: 1.5px solid #C9A84C`).

### Screen 0 — Map: Browsing

Full-screen map (OpenStreetMap tiles via react-native-maps). No drawer or sidebar.

Overlaid UI:
- **Search bar** (glass surface, top): tap to go to Explore screen
- **Layer toggle** (top-right): cycles through 2D+buildings / Satellite / Topographic
- **Historic marker pins**: custom sign-post shaped marker — a small colored rectangle (state color) on a gold post. PA = `#003087`, KY = `#1A1200`, default = `#003087`. Pin size: 20×28dp.
- **Business context pins**: tiny circles (`#3A3428`, 5dp diameter) for surrounding POIs — visual context only, not tappable
- **User location**: gold dot with animated pulsing ring

Tap a historic marker pin → goes to Screen 1 (Pin Selected).

### Screen 1 — Map: Pin Selected

Same map. Selected pin gets a gold selection ring. A callout shows distance ("0.8 mi").

Bottom sheet (¼ screen, slides up):
- State badge (colored per state) + era badge
- Marker name (Cormorant Garamond, 22sp)
- Distance pill with milepost icon
- Brief description (2–3 sentences)
- Buttons: **Full Detail** (→ Screen 5) | **Navigate** (opens Google Maps/Waze) | **Save** (bookmark)

If TTS is reading: show mic pip indicator at top center with animated waveform.

### Screen 2 — Explore / Search

Not a map screen. Background: blurred/darkened map or plain `--bg` surface.

Components:
- Search input (full-width, prominent)
- Filter chips (horizontal scrollable): All / People / Places / Events / Colonial / Civil War / Revolutionary / Industrial / Pennsylvania (and other nearby states)
- Sort toggle: Distance ↓ / Name / Era
- Result count ("247 markers nearby")
- Results list: each card shows pin icon (state-colored), marker name (serif), state badge, distance, era

### Screen 3 — Nearby Alert (Passive / Driving)

Triggered automatically when within alert distance of a marker.

Map shows:
- User location with heading arrow
- Dotted gold path line to approaching marker
- Destination marker (large glow ring)

Bottom banner (slides up, gold top border):
- "APPROACHING MARKER · 0.8 mi" (small caps, gold)
- Marker name (Cormorant Garamond)
- Description excerpt
- Animated TTS waveform (5 bars, staggered animation)
- Buttons: **More Info** | **Navigate Here** | **Skip**
- Voice command hint strip: "more info" / "navigate here" / "skip" / "pause"
- Mic pip indicator (listening state)

### Screen 4 — GPS Navigation

Active when user taps Navigate Here from Screen 3 (links to Google Maps or Waze — Waymark does NOT do in-app routing).

This screen shows within Waymark while the user has the external nav app open:
- Turn-by-turn panel at top (from Google Maps deep link, or just a "navigation active" banner)
- Passenger card at bottom: sign thumbnail + marker name + "Arriving in X mi" + TTS waveform

> **Implementation note:** Navigation links out via deep link (`maps://` or `waze://`). The passenger card stays visible in the Waymark app. User switches back to Waymark to see marker context; switches to Maps app for actual turn-by-turn. No routing API needed.

### Screen 5 — Marker Detail

Full detail view.

Components:
- Back button (→ previous screen)
- Sign graphic: rendered as an actual state historical marker (SVG, using state's real colors and border style). PA = blue `#003087` face, double gold border. Marker name and inscription in serif.
- Gallery dots (future image gallery; v1 shows 3 dots, first dot active)
- Coordinate display (monospace, small)
- State badge + era badge
- Marker name (Cormorant Garamond, 26sp)
- Full description
- "Erected [year] by [organization]" attribution
- Buttons: **Directions** (→ Google Maps) | **More Info** (→ in-app webview of source_url) | **Save**
- In-app note: "Opens within Waymark · Open in browser ↗"

### Screen 6 — Alert Settings

Components:
- Push Notifications toggle
- Sound toggle
- Alert Distance: segmented control for Driving (0.5 / 1 / 2 mi) and Walking/Biking (500 ft / 0.25 mi / 0.5 mi)
- Category filter chips (multiselect, same set as Explore)
- Exclusion Zones: three-tab UI (Zip Code / City / Draw on Map)
  - Zip and City: text input + Add button
  - Draw on Map: opens map with polygon drawing tool (v1: stub/placeholder is acceptable)
  - Existing zones shown as dismissible chips

---

## Voice Workflow

The mic is **never always-on**. It opens only at specific decision points.

### Trigger Points

1. App detects a marker within alert distance
2. TTS begins reading the marker description aloud (expo-speech)
3. After TTS completes (or user taps a button mid-read): prompt plays — "Say 'more info', 'navigate here', or 'skip'"
4. Voice recognition opens (@react-native-voice/voice) with a 5-second timeout
5. If recognized: execute command immediately
6. If timeout or no match: show fallback buttons (More Info / Navigate Here / Skip) on screen

### Recognized Commands

| Utterance | Action |
|---|---|
| "more info", "tell me more", "details" | Open Marker Detail (Screen 5) |
| "navigate here", "take me there", "go there" | Open Google Maps/Waze with coordinates |
| "skip", "next", "pass" | Dismiss alert; continue driving |
| "pause", "stop reading" | Stop TTS; keep alert banner visible |
| "save it", "bookmark" | Add to Saved |

### Fallback (no internet / voice timeout)

Show on-screen buttons. Mic closes. User taps to respond.

### Internet Requirement

Android's built-in speech recognition (Google) requires internet in most cases. App gracefully falls back to tap interface without error messaging. A future iteration may use an offline speech recognition library (Whisper-based) but this is out of scope for v1.

---

## Background Proximity Detection

Uses `expo-task-manager` + `expo-location` background location. When app is backgrounded or screen is off:

1. Background task polls user location at configurable interval (default: every 30 seconds while moving)
2. SQL query: `SELECT * FROM markers WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?` using a bounding box derived from `(lat ± alert_distance_degrees, lon ± alert_distance_degrees)`
3. If marker within `alert_distance` and not in `exclusion_zones` and not already alerted within last 24h: fire push notification
4. Track recently-alerted markers in memory (or a lightweight `alerted_markers` table with TTL) to prevent re-alerting the same marker on the same trip

### Push Notification Content

- Title: marker name
- Body: first sentence of description
- Action buttons (Android notification actions): More Info / Navigate / Skip

---

## Design System

### Colors (dark theme — default)

```
--bg:       #0F0D0A   /* near-black, warm undertone */
--bg2:      #0A0806   /* deepest, map background */
--surf:     #1C1914   /* card / sheet surface */
--surf2:    #252018   /* elevated surface */
--ink:      #F0E8D8   /* primary text, warm white */
--ink2:     #9E9080   /* secondary text */
--ink3:     #5A5248   /* tertiary / disabled */
--gold:     #C9A84C   /* accent; historical marker gilt */
--gold-lt:  #E0C06A   /* lighter gold for gradients */
--gold-dim: rgba(201,168,76,0.13)  /* gold tint backgrounds */
--sage:     #7A9B80   /* NPS green; secondary accent */
--pa-blue:  #003087   /* Pennsylvania marker color */
--border:   rgba(255,255,255,0.07)
--border-g: rgba(201,168,76,0.20)  /* gold-tinted border */
```

### Colors (light theme)

```
--bg:       #F0E8D8
--bg2:      #E4DACA
--surf:     #FAF6EE
--surf2:    #FFFFFF
--ink:      #1A1612
--ink2:     #7A6E60
--ink3:     #B0A898
--gold:     #B8922A
--gold-dim: rgba(184,146,42,0.14)
--sage:     #4E7A54
--border:   rgba(0,0,0,0.08)
```

### Typography

- **Display / marker names:** Cormorant Garamond (400, 500, 600, italic variants)
  - Marker names: 22–26sp, weight 500
  - Sign graphic text: 500–600
- **UI / body / labels:** DM Sans (300, 400, 500, 600)
  - Body: 13–14sp, weight 400
  - Buttons: 12sp, weight 600
  - Small caps labels: 10sp, weight 600, letter-spacing 0.10em, text-transform uppercase
- **Coordinates:** system monospace, 10sp

### Navigation Bar

Gold keyline on top: `borderTopWidth: 1.5, borderTopColor: '#C9A84C'`  
Background: `rgba(15,13,10,0.92)` with `backdropFilter: blur(22px)`  
Height: 74dp  
4 tabs: Map / Explore / Saved / Settings  
Active tab: gold label color + 4dp gold dot below icon  
Inactive: 45% opacity

### Map Pins

Historic marker pin (custom marker component):
```
Post:  1.5dp wide gold line, 12dp tall
Sign:  20×14dp rect, rounded 2dp corners
       Fill = state color (PA=#003087, default=#003087)
       Stroke = gold #C9A84C, 1.2dp
Glow:  ellipse behind sign, gold 15% opacity
```

Business context pins: 5dp circle, `#3A3428`, 80% opacity, not tappable.

### State Sign Colors

| State | Sign Color |
|---|---|
| PA | `#003087` (blue) |
| KY | `#1A1200` (black) |
| OH | `#003087` (blue) |
| WV | `#003087` (blue) |
| MD | `#2D1A00` (brown) |
| Default | `#003087` |

---

## App Architecture

```
app/
  (tabs)/
    index.tsx          -- Map screen (tab 0)
    explore.tsx        -- Explore/Search (tab 1)
    saved.tsx          -- Saved markers (tab 2)
    settings/
      index.tsx        -- Settings overview
      alerts.tsx       -- Alert Settings (Screen 6)
  marker/[id].tsx      -- Marker Detail (Screen 5)
  _layout.tsx          -- Root layout, tab navigation

components/
  map/
    MapView.tsx        -- Main map with pins
    MarkerPin.tsx      -- Custom sign-post pin
    PinSheet.tsx       -- Bottom sheet (Screen 1)
  driving/
    AlertBanner.tsx    -- Proximity alert (Screen 3)
    PassengerCard.tsx  -- Navigation companion (Screen 4)
  ui/
    Badge.tsx
    DistancePill.tsx
    TtsWave.tsx        -- Animated waveform bars
    MicPip.tsx         -- Recording indicator

services/
  database.ts          -- SQLite setup, queries
  location.ts          -- GPS + background task registration
  tts.ts               -- expo-speech wrapper + queue
  voice.ts             -- @react-native-voice wrapper + fallback
  proximity.ts         -- Bounding box query, alert logic
  notifications.ts     -- expo-notifications setup
  dataSync.ts          -- Overpass API fetch + import pipeline

hooks/
  useNearbyMarkers.ts  -- Reactive query, refreshes on location change
  useAlertSettings.ts  -- Settings from SQLite
  useVoiceCommand.ts   -- Voice session management

constants/
  stateColors.ts       -- Map of state abbrev → sign color
  categories.ts        -- Category and era definitions
  design.ts            -- Token values
```

---

## Key Implementation Notes

### Offline-First

- All marker data lives in SQLite. The app works with no internet after first launch.
- Map tiles: react-native-maps caches tiles automatically. For known trip corridors, consider pre-fetching tiles on WiFi.
- Voice recognition degrades gracefully (tap fallback) when offline.

### Proximity Query Performance

The SQLite bounding box query must be fast. With ~50,000 markers, a simple `WHERE lat BETWEEN x1 AND x2 AND lon BETWEEN y1 AND y2` with the composite index is sufficient — no spatial extension needed. Run this query in the background task, not on the main thread.

Convert alert distance to degrees:
- 1 mile ≈ 0.0145° latitude; longitude varies by latitude (use `cos(lat)` correction)

### TTS Queue

Use a queue so multiple nearby markers don't interrupt each other. Read one at a time; subsequent alerts wait or get batched.

### Voice Recognition Error Handling

@react-native-voice/voice can fail silently on Android in certain states. Wrap in try/catch; always show fallback buttons as a timeout safety net regardless of error state.

### Navigation Deep Links

- Google Maps: `https://www.google.com/maps/dir/?api=1&destination={lat},{lon}`
- Waze: `https://waze.com/ul?ll={lat},{lon}&navigate=yes`
- Use `Linking.openURL()` — no SDK required

### In-App Web View

`expo-web-browser` opens a Chrome Custom Tab (Android) / SFSafariViewController (iOS) that keeps the user in-app with a native "Done" button to return. This is the correct approach for HMDB links and state database pages.

### Permission Flow

Request in order:
1. Location (foreground) — required at onboarding
2. Location (background) — request after explaining benefit ("Get alerted even when screen is off")
3. Notifications — request alongside background location explanation

Never request all at once. Background location on Android 10+ requires a separate permission dialog after foreground is granted.

---

## Out of Scope for v1

- In-app image gallery (images linked from external sources only)
- In-app routing / turn-by-turn
- User accounts / social features
- Ratings, comments, trip logs
- Voice activation ("Hey Waymark")
- Explorer mode / find-the-sign game
- Trail / bike / walking trip modes
- Offline speech recognition
- iOS build / App Store submission

---

## Reference: V2 UI Mockup

A complete 7-screen interactive HTML mockup exists at `/tmp/waymark-v2.html` (also sent as a file in the conversation). It shows the exact visual design for all screens including the map layout, pin styles, bottom sheets, nav bar, alert banner, GPS navigation companion, marker detail view, and settings screen. Use it as the visual reference for every component. The mockup uses dark theme by default with a system/light toggle.
