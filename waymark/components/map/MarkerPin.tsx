import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Ellipse, Line, Rect } from 'react-native-svg';

import { PIN } from '@/constants/design';
import { signColorFor } from '@/constants/stateColors';

const GOLD = '#C9A84C';

/**
 * The historic-marker pin: a small state-colored sign on a gold post, with a
 * soft gold glow behind it so it stays findable against a dark satellite tile.
 *
 * Drawn at 20×28dp per the spec. `selected` adds the gold selection ring from
 * Screen 1.
 */
export function MarkerPin({
  state,
  selected = false,
  scale = 1,
}: {
  state?: string | null;
  selected?: boolean;
  scale?: number;
}) {
  const w = PIN.totalWidth * scale;
  const h = PIN.totalHeight * scale;
  const face = signColorFor(state);

  const signW = PIN.signWidth;
  const signH = PIN.signHeight;
  const cx = PIN.totalWidth / 2;

  return (
    <View style={{ width: w, height: h }} pointerEvents="none">
      <Svg width={w} height={h} viewBox={`0 0 ${PIN.totalWidth} ${PIN.totalHeight}`}>
        {/* Glow */}
        <Ellipse cx={cx} cy={signH / 2 + 1} rx={signW / 2 + 3} ry={signH / 2 + 2} fill={GOLD} opacity={0.15} />

        {/* Post */}
        <Line
          x1={cx}
          y1={signH}
          x2={cx}
          y2={signH + PIN.postHeight}
          stroke={GOLD}
          strokeWidth={PIN.postWidth}
          strokeLinecap="round"
        />

        {/* Selection ring — sits behind the sign face */}
        {selected && (
          <Rect
            x={cx - signW / 2 - 2.5}
            y={0.5 - 2.5 + 1}
            width={signW + 5}
            height={signH + 5}
            rx={PIN.signRadius + 2}
            fill="none"
            stroke={GOLD}
            strokeWidth={1.5}
            opacity={0.9}
          />
        )}

        {/* Sign face */}
        <Rect
          x={cx - signW / 2}
          y={1}
          width={signW}
          height={signH}
          rx={PIN.signRadius}
          fill={face}
          stroke={GOLD}
          strokeWidth={PIN.strokeWidth}
        />
        {/* Inner gilt keyline, the way real cast markers are bordered */}
        <Rect
          x={cx - signW / 2 + 2}
          y={3}
          width={signW - 4}
          height={signH - 4}
          rx={1}
          fill="none"
          stroke={GOLD}
          strokeWidth={0.5}
          opacity={0.55}
        />
      </Svg>
    </View>
  );
}

/**
 * The tiny context dots for surrounding businesses. Purely visual — the map
 * never makes these tappable.
 */
export function PoiDot({ color }: { color: string }) {
  return (
    <View
      pointerEvents="none"
      style={[styles.poi, { backgroundColor: color }]}
    />
  );
}

const styles = StyleSheet.create({
  poi: {
    width: PIN.poiDotSize,
    height: PIN.poiDotSize,
    borderRadius: PIN.poiDotSize / 2,
    opacity: 0.8,
  },
});
