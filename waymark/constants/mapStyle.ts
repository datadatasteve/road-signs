/**
 * Google Maps style JSON matching the Waymark palette.
 *
 * v1 drew the base map itself from OpenStreetMap raster tiles via `UrlTile`
 * with `mapType="none"`. That produced a completely blank map on device for
 * every layer — and because all three layers were tile-based, all three failed
 * together. Two things were working against it: tile overlays are unreliable
 * under React Native's New Architecture in react-native-maps 1.27, and OSM's
 * tile usage policy blocks clients it can't identify.
 *
 * The base map is now the native Google map, which needs no tile fetching and
 * is guaranteed to render wherever the SDK initialises. This style JSON is what
 * keeps the warm near-black look from the mockup instead of Google's default.
 */

export const DARK_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#0F0D0A' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#9E9080' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0A0806' }] },

  // Administrative
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: '#2A241A' }] },
  { featureType: 'administrative.land_parcel', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative.neighborhood', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative.locality', elementType: 'labels.text.fill', stylers: [{ color: '#B9A98F' }] },

  // Landscape — warm near-black, with buildings a shade above it
  { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#0D0B08' }] },
  { featureType: 'landscape.man_made', elementType: 'geometry', stylers: [{ color: '#131008' }] },

  // Parks / green space
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#0D1209' }] },
  { featureType: 'poi.park', elementType: 'labels.text.fill', stylers: [{ color: '#4A5F4E' }] },
  // The app draws its own historic markers; Google's POI labels only compete.
  { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },

  // Roads
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1E1A14' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#161310' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#7A6E60' }] },
  { featureType: 'road.local', elementType: 'geometry', stylers: [{ color: '#161310' }] },
  { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#221D16' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#2B2418' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#3A3020' }] },
  { featureType: 'road.highway.controlled_access', elementType: 'geometry', stylers: [{ color: '#332B1C' }] },

  // Transit
  { featureType: 'transit', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit.line', elementType: 'geometry', stylers: [{ color: '#1A1710' }] },

  // Water — the one cool note in an otherwise warm palette, as in the mockup
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0B1420' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#3E5061' }] },
];

export const LIGHT_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#F0E8D8' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#7A6E60' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#FAF6EE' }] },
  { featureType: 'administrative.land_parcel', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative.neighborhood', stylers: [{ visibility: 'off' }] },
  { featureType: 'landscape.man_made', elementType: 'geometry', stylers: [{ color: '#E7DDCA' }] },
  { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#D9E0CD' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#FAF6EE' }] },
  { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#F3E3B8' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#E2CE9A' }] },
  { featureType: 'transit', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#C5D3DE' }] },
];
