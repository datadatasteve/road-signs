# Waymark — V1 Review & V2 Requirements

This document covers broken features, required fixes, UX changes, and new requirements surfaced from v1 testing. Items are ordered by severity. Use this alongside the original build spec and the v2 UI mockup (waymark-v2.html).

---

## Data Source — Critical Decision

**HMDB (hmdb.org — Historical Marker Database) must be integrated as a primary data source.** This was the intention from the start and addresses most of the accuracy and content complaints below.

HMDB provides:
- Accurate inscription text (verbatim from the physical sign)
- Actual photographs of signs (with photographer credits — display these in-app)
- Correct source URLs per marker
- Geographic coordinates

HMDB does not have a public API. Options in priority order:
1. Bulk data agreement / contact HMDB directly
2. Structured scrape at import time (not runtime) — scrape once, store in SQLite, respect robots.txt and rate limits
3. Use HMDB URLs as deep links where OSM data is missing or unverified

OSM remains the geographic backbone (coordinates, coverage). HMDB fills inscription text, photos, and source links. Deduplicate across sources as the spec describes (50m radius + name match across sources only).

---

## Broken — Fix Before Anything Else

**Map does not load.** No tiles appear for any map type (2D, satellite, topographic). This is the primary feature of the app. Diagnose and fix before other work.

**Home location defaults to West Chester, PA.** User location permission is either not being requested, not being granted, or is being ignored. The app should use the device's actual GPS position. Do not hardcode or assume a default location.

**Settings toggles non-functional.** Push notification and sound toggles do not toggle on/off. These need to be wired to real state.

**Sign text is generated/hallucinated, not sourced.** Example: a sign labeled "Preston Veterans Memorial" in the app contains fabricated inscription text. The physical sign (verifiable on HMDB) is about the Pressed Steel Car Company — an entirely different subject. All inscription text must come from a verified source (HMDB primary, OSM secondary). Do not generate or infer text.

---

## Voice / TTS — Behavior Fix Required

**Current behavior (wrong):** Tapping a marker on the Map tab auto-plays TTS. The only dismissal options are Directions, More Info, or Skip. Skip loads the next nearest marker and auto-plays again, creating an endless loop with no way to stop audio without leaving the screen.

**Required behavior:**
- TTS auto-play occurs only during active driving mode — when a proximity alert fires (background task or foreground detection). Not on manual map tap.
- Manual tap on a map pin opens the bottom sheet (pin selected state) silently. The user initiates Listen by tapping the Listen button.
- The active driving alert sheet must have a visible Stop / Dismiss button that halts TTS and closes the alert without loading another marker.
- Skip in driving mode dismisses the current alert only. It does not queue or load the next marker automatically.

Note: Voice commands and screen-off alerts do not function in Expo Go. This is expected — test these features in the APK build only.

---

## Explore Tab

**No in-app marker content.** Tapping a result shows no description. "More Info" opens a Google search, which is unreliable and sometimes returns wrong results (see Preston example above).

Required:
- Tapping a result expands an in-app summary showing the inscription text (from HMDB/OSM) and one photo if available.
- "More Info" should deep-link to the marker's HMDB page (e.g., `https://www.hmdb.org/m.asp?m=XXXXX`), not a Google search. Load in the in-app browser (Chrome Custom Tab on Android).

**Filter taxonomy — replace current pills with the following:**

*Era* — two axes:
- Decade of the event/person/place (1600s, 1700s, 1800s, 1900–1950, 1950–2000, 2000s)
- Conflict (Revolutionary War, War of 1812, Civil War, WWI, WWII, Korean War, Vietnam War, Gulf War)

*People* — sub-filter by role: Athlete, Musician, Politician, Activist, Scientist, Military, Religious, Other

*Structures* — sub-filter by type: Industrial, Cultural/Arts, Commercial, Religious, Government, Transportation

*Events* — no sub-filter needed at this stage

*State* — existing, keep

Remove or demote "Modern" (ambiguous). Remove standalone "Era" from the sort options — era is now a filter, not a sort axis. Sorts should be: Distance, Name (A–Z), Year (oldest/newest).

**Nearby distance is ambiguous.** "15 markers nearby" showed a result 82 miles away. 

Required:
- Remove the implicit "nearby" qualifier from result counts.
- Add a distance filter: slider or input from <1 mile to 300 miles. Default: 25 miles.
- Load results in batches (pagination) so large radius searches don't block the UI.
- Distance filter is independent of the driving proximity alert distance in Settings.

---

## Settings Tab

**Alert distance needs more range and a custom input.** Current options are insufficient for highway driving.

Required defaults (selectable): 0.25 mi, 0.5 mi, 1 mi, 2 mi, 5 mi, 10 mi
Plus: a custom input field for any value.

The existing concern about category filtering causing large result loss may be a data coverage issue (OSM inscriptions are sparse — only ~18% have text per the build report). This becomes less of a problem once HMDB is the primary source. Revisit the warning copy once HMDB is integrated.

---

## UI / UX

**Image carousel dots appear when there are no images.** Hide the dots entirely when a marker has zero or one photo. Do not show a carousel affordance there's nothing to scroll.

**No photo fallback.** When a marker has no photo in HMDB or OSM, display the generated sign graphic (the state-colored marker SVG already in the app). Do not show a broken image or empty space.

**"Back" navigating out of the app to Expo Go.** Likely an Expo Go navigation artifact. Verify this does not occur in the APK build. If it does, investigate expo-router stack configuration.

---

## Saved Tab

**Add a map view within the Saved tab.** Users should be able to see all saved markers on a map, separate from the main Map tab (which should stay unfiltered and clean). The Saved tab map follows the same pin and interaction patterns as the main map but scoped to saved markers only.

---

## What Is Working — Do Not Regress

- Listen (TTS) on marker detail screen functions correctly.
- Directions successfully opens Google Maps with correct routing from user's current location to the marker.
- Saving a marker works correctly.

---

## Out of Scope for V2

- Voice activation ("Hey Waymark") — future iteration
- Offline map tile caching — future iteration
- User-submitted photos or corrections
- Social / sharing features
