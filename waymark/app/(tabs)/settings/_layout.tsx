import React from 'react';
import { Stack } from 'expo-router';

import { useColors } from '@/hooks/useTheme';

export default function SettingsLayout() {
  const c = useColors();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: c.bg },
        animation: 'slide_from_right',
      }}
    />
  );
}
