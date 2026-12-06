import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { FONTS, RADIUS, SPACE } from '@/constants/design';
import { signColorFor } from '@/constants/stateColors';

const GOLD = '#C9A84C';

/**
 * A rendering of the physical marker itself — cast face in the state's color,
 * double gold border, serif title and inscription.
 *
 * Deliberately built from views and text rather than an SVG with embedded
 * text: the inscription length varies wildly between markers, and letting the
 * text engine wrap and shrink it keeps every marker legible without measuring.
 */
export function SignGraphic({
  name,
  inscription,
  state,
  erectedBy,
  erectedYear,
}: {
  name: string;
  inscription?: string | null;
  state?: string | null;
  erectedBy?: string | null;
  erectedYear?: number | null;
}) {
  const face = signColorFor(state);

  // Long inscriptions get smaller type so the plaque keeps its proportions.
  const body = inscription?.trim() ?? '';
  const bodySize = body.length > 420 ? 11 : body.length > 220 ? 12.5 : 14;

  return (
    <View style={styles.wrap}>
      {/* Outer gilt border */}
      <View style={[styles.outer, { backgroundColor: face }]}>
        {/* Inner gilt keyline — the double border real markers carry */}
        <View style={styles.inner}>
          <Text style={styles.title} numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.7}>
            {name}
          </Text>

          <View style={styles.rule} />

          {body ? (
            <Text style={[styles.body, { fontSize: bodySize }]}>{body}</Text>
          ) : (
            <Text style={[styles.body, styles.bodyEmpty, { fontSize: bodySize }]}>
              No inscription text has been recorded for this marker.
            </Text>
          )}

          {(erectedBy || erectedYear) && (
            <Text style={styles.attribution} numberOfLines={2}>
              {[erectedYear, erectedBy].filter(Boolean).join(' · ')}
            </Text>
          )}
        </View>
      </View>

      {/* Posts */}
      <View style={styles.posts}>
        <View style={styles.post} />
        <View style={styles.post} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  outer: {
    width: '100%',
    borderRadius: RADIUS.md,
    borderWidth: 2.5,
    borderColor: GOLD,
    padding: 5,
  },
  inner: {
    borderWidth: 1,
    borderColor: GOLD,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACE.lg,
    paddingVertical: SPACE.lg,
    alignItems: 'center',
    gap: SPACE.md,
  },
  title: {
    fontFamily: FONTS.displaySemiBold,
    fontSize: 22,
    lineHeight: 27,
    color: GOLD,
    textAlign: 'center',
    letterSpacing: 0.4,
  },
  rule: { height: 1, width: '35%', backgroundColor: GOLD, opacity: 0.6 },
  body: {
    fontFamily: FONTS.display,
    lineHeight: 21,
    color: GOLD,
    textAlign: 'center',
    opacity: 0.95,
  },
  bodyEmpty: { fontFamily: FONTS.displayItalic, opacity: 0.7 },
  attribution: {
    fontFamily: FONTS.displayItalic,
    fontSize: 11,
    color: GOLD,
    opacity: 0.75,
    textAlign: 'center',
    marginTop: SPACE.xs,
  },
  posts: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 90,
    marginTop: -1,
  },
  post: { width: 5, height: 26, backgroundColor: GOLD, opacity: 0.55, borderRadius: 1 },
});
