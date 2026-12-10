import { Alert, Linking, Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

/**
 * Waymark does no routing of its own. "Navigate" hands the coordinates to a
 * real nav app over a deep link, which is why there is no routing API, no key,
 * and no cost.
 */

export function googleMapsUrl(lat: number, lon: number, label?: string): string {
  const dest = `${lat},${lon}`;
  const query = label ? `&destination_place_id=&travelmode=driving` : '&travelmode=driving';
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}${query}`;
}

export function wazeUrl(lat: number, lon: number): string {
  return `https://waze.com/ul?ll=${lat},${lon}&navigate=yes`;
}

export type NavApp = 'google' | 'waze';

async function open(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * Opens the marker in an external nav app.
 *
 * Prefers Waze when it is installed (it handles a mid-drive reroute better),
 * falling back to Google Maps, which resolves to the browser if the app is
 * absent. `preferred` overrides the probe.
 */
export async function navigateTo(
  lat: number,
  lon: number,
  label?: string,
  preferred?: NavApp,
): Promise<boolean> {
  if (preferred === 'waze') return open(wazeUrl(lat, lon));
  if (preferred === 'google') return open(googleMapsUrl(lat, lon, label));

  if (Platform.OS !== 'web') {
    try {
      if (await Linking.canOpenURL('waze://')) {
        if (await open(wazeUrl(lat, lon))) return true;
      }
    } catch {
      // canOpenURL needs a manifest query entry to answer honestly; if it
      // can't, fall through to Google Maps rather than failing.
    }
  }
  return open(googleMapsUrl(lat, lon, label));
}

/** Prompts for the nav app rather than guessing. Used by explicit taps. */
export function navigateWithChoice(lat: number, lon: number, label?: string): void {
  Alert.alert('Navigate', label ?? 'Open directions in…', [
    { text: 'Google Maps', onPress: () => void open(googleMapsUrl(lat, lon, label)) },
    { text: 'Waze', onPress: () => void open(wazeUrl(lat, lon)) },
    { text: 'Cancel', style: 'cancel' },
  ]);
}

/**
 * "More Info" — opens the source page in a Chrome Custom Tab / SFSafariViewController,
 * which keeps the user inside Waymark with a native Done button.
 */
export async function openSourceUrl(url: string, tint: string, bg: string): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url, {
      toolbarColor: bg,
      controlsColor: tint,
      enableBarCollapsing: true,
      showTitle: true,
      dismissButtonStyle: 'done',
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.OVER_FULL_SCREEN,
    });
  } catch {
    await open(url);
  }
}

/* ------------------------------------------------------------------ */
/* "More Info" — always HMDB, never a web search                       */
/* ------------------------------------------------------------------ */

/**
 * Canonical HMDB marker URL. Format taken from Wikidata's formatter URL for
 * property P7883 (Historical Marker Database ID), not guessed.
 */
export function hmdbMarkerUrl(hmdbId: string | number): string {
  return `https://www.hmdb.org/m.asp?m=${encodeURIComponent(String(hmdbId))}`;
}

/**
 * HMDB keyword search, used when we don't know the marker's HMDB number.
 *
 * Note: this URL couldn't be verified from here — HMDB sits behind a Cloudflare
 * bot challenge that 403s every automated request. It resolves normally in the
 * Custom Tab, because that's a real browser session.
 */
export function hmdbSearchUrl(name: string, state?: string | null): string {
  const q = `${name} ${state ?? ''}`.trim();
  return `https://www.hmdb.org/results.asp?SearchFor=${encodeURIComponent(q)}`;
}

/**
 * Resolves where "More Info" should go for a marker.
 *
 * A web search is never one of the options. v1 fell back to Google, which
 * returned unrelated pages and made verifying a marker's text impossible —
 * the single biggest source of distrust in the content.
 */
export function moreInfoUrl(marker: {
  id?: string;
  name: string;
  state?: string | null;
  hmdb_id?: string | null;
  source_url?: string | null;
}): { url: string; label: string; exact: boolean } {
  if (marker.hmdb_id) {
    return { url: hmdbMarkerUrl(marker.hmdb_id), label: 'HMDB', exact: true };
  }
  const src = marker.source_url?.trim();
  if (src) {
    const existing = /hmdb\.org/i.test(src);
    return {
      url: src,
      label: existing ? 'HMDB' : 'Official source',
      exact: true,
    };
  }
  // Markers imported from OSM always have a node page, and it carries whatever
  // the mappers recorded (operator, dates, website) even when there is no
  // inscription to show. A link that always exists beats a search that may
  // come up empty — so it goes before the HMDB search fallback.
  const osmNode = marker.id?.match(/^osm_(\d+)$/)?.[1];
  if (osmNode) {
    return { url: `https://www.openstreetmap.org/node/${osmNode}`, label: 'OpenStreetMap', exact: true };
  }
  return { url: hmdbSearchUrl(marker.name, marker.state), label: 'Search HMDB', exact: false };
}
