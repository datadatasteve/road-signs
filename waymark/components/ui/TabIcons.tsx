import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type TabIconName = 'map' | 'explore' | 'saved' | 'settings';

/**
 * Hand-drawn tab glyphs rather than an icon font — they're stroked to match the
 * marker pin's 1.2dp gilt keyline, which an off-the-shelf set wouldn't.
 */
export function TabIcon({
  name,
  color,
  size = 22,
}: {
  name: TabIconName;
  color: string;
  size?: number;
}) {
  const common = {
    stroke: color,
    strokeWidth: 1.4,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'map' && (
        <>
          <Path d="M9 4.5 3.5 6.8v12.7L9 17.2l6 2.3 5.5-2.3V4.5L15 6.8Z" {...common} />
          <Path d="M9 4.5v12.7M15 6.8v12.7" {...common} />
        </>
      )}
      {name === 'explore' && (
        <>
          <Circle cx="11" cy="11" r="6.8" {...common} />
          <Path d="m16.2 16.2 4 4" {...common} />
        </>
      )}
      {name === 'saved' && (
        <Path d="M7 3.8h10a1 1 0 0 1 1 1v15.4l-6-3.6-6 3.6V4.8a1 1 0 0 1 1-1Z" {...common} />
      )}
      {name === 'settings' && (
        <>
          <Rect x="3.5" y="5.5" width="17" height="2.6" rx="1.3" {...common} />
          <Circle cx="9" cy="6.8" r="2.3" {...common} fill="none" />
          <Rect x="3.5" y="15.9" width="17" height="2.6" rx="1.3" {...common} />
          <Circle cx="15" cy="17.2" r="2.3" {...common} fill="none" />
        </>
      )}
    </Svg>
  );
}
