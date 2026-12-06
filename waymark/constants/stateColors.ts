/**
 * State historical-marker sign colors.
 *
 * The spec's table is authoritative; every state not listed there falls back to
 * DEFAULT_SIGN_COLOR. Add entries here as real sign colors are confirmed —
 * nothing else in the app needs to change.
 */

export const DEFAULT_SIGN_COLOR = '#003087';

export const STATE_SIGN_COLORS: Record<string, string> = {
  PA: '#003087', // blue
  KY: '#1A1200', // black
  OH: '#003087', // blue
  WV: '#003087', // blue
  MD: '#2D1A00', // brown
};

export function signColorFor(state?: string | null): string {
  if (!state) return DEFAULT_SIGN_COLOR;
  return STATE_SIGN_COLORS[state.toUpperCase()] ?? DEFAULT_SIGN_COLOR;
}

/**
 * Text color that reads on a given sign face. Every color currently in use is
 * dark, so this is gold across the board, but keep the branch for lighter faces.
 */
export function signTextColorFor(state?: string | null): string {
  return '#C9A84C';
}

export const STATE_NAMES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California',
  CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia',
  FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana',
  ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan',
  MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota',
  OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
  RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee',
  TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington',
  WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};
