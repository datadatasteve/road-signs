/**
 * Design tokens — Waymark
 * Values transcribed directly from the build spec's Design System section.
 * Dark is the default theme; light is a full override of the same token names.
 */

export type ThemeName = 'dark' | 'light';

export type Palette = {
  bg: string;
  bg2: string;
  surf: string;
  surf2: string;
  ink: string;
  ink2: string;
  ink3: string;
  gold: string;
  goldLt: string;
  goldDim: string;
  sage: string;
  paBlue: string;
  border: string;
  borderG: string;
  /** Semi-opaque nav bar fill */
  navBg: string;
  /** Tiny business-context POI dots on the map */
  poiDot: string;
};

export const DARK: Palette = {
  bg: '#0F0D0A',
  bg2: '#0A0806',
  surf: '#1C1914',
  surf2: '#252018',
  ink: '#F0E8D8',
  ink2: '#9E9080',
  ink3: '#5A5248',
  gold: '#C9A84C',
  goldLt: '#E0C06A',
  goldDim: 'rgba(201,168,76,0.13)',
  sage: '#7A9B80',
  paBlue: '#003087',
  border: 'rgba(255,255,255,0.07)',
  borderG: 'rgba(201,168,76,0.20)',
  navBg: 'rgba(15,13,10,0.92)',
  poiDot: '#3A3428',
};

export const LIGHT: Palette = {
  bg: '#F0E8D8',
  bg2: '#E4DACA',
  surf: '#FAF6EE',
  surf2: '#FFFFFF',
  ink: '#1A1612',
  ink2: '#7A6E60',
  ink3: '#B0A898',
  gold: '#B8922A',
  goldLt: '#D9B347',
  goldDim: 'rgba(184,146,42,0.14)',
  sage: '#4E7A54',
  paBlue: '#003087',
  border: 'rgba(0,0,0,0.08)',
  borderG: 'rgba(184,146,42,0.28)',
  navBg: 'rgba(240,232,216,0.94)',
  poiDot: '#B0A898',
};

export const PALETTES: Record<ThemeName, Palette> = { dark: DARK, light: LIGHT };

/** Font families, as registered by expo-font in app/_layout.tsx */
export const FONTS = {
  /** Cormorant Garamond — display / marker names */
  display: 'CormorantGaramond_400Regular',
  displayMedium: 'CormorantGaramond_500Medium',
  displaySemiBold: 'CormorantGaramond_600SemiBold',
  displayItalic: 'CormorantGaramond_400Regular_Italic',
  /** DM Sans — UI / body / labels */
  bodyLight: 'DMSans_300Light',
  body: 'DMSans_400Regular',
  bodyMedium: 'DMSans_500Medium',
  bodySemiBold: 'DMSans_600SemiBold',
  /** System monospace — coordinates */
  mono: 'monospace' as const,
} as const;

/** Type scale from the spec (sp values map 1:1 to RN's density-independent units) */
export const TYPE = {
  markerNameSm: 22,
  markerNameLg: 26,
  body: 14,
  bodySm: 13,
  button: 12,
  smallCaps: 10,
  coords: 10,
} as const;

/** Small-caps label style used for section headers and the alert banner's eyebrow */
export const SMALL_CAPS = {
  fontFamily: FONTS.bodySemiBold,
  fontSize: TYPE.smallCaps,
  letterSpacing: TYPE.smallCaps * 0.1,
  textTransform: 'uppercase' as const,
};

export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const RADIUS = { sm: 4, md: 8, lg: 14, xl: 22, pill: 999 } as const;

/** Bottom nav bar geometry */
export const NAV = {
  height: 74,
  keylineWidth: 1.5,
  inactiveOpacity: 0.45,
  activeDotSize: 4,
} as const;

/** Map pin geometry (dp) */
export const PIN = {
  postWidth: 1.5,
  postHeight: 12,
  signWidth: 20,
  signHeight: 14,
  signRadius: 2,
  strokeWidth: 1.2,
  /** Full tappable footprint: 20x28dp per spec */
  totalWidth: 20,
  totalHeight: 28,
  poiDotSize: 5,
} as const;
