import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs } from 'expo-router';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';

import { FONTS, NAV, SPACE, TYPE } from '@/constants/design';
import { TabIcon, type TabIconName } from '@/components/ui/TabIcons';
import { useColors, useTheme } from '@/hooks/useTheme';

/** Only the two fields this bar reads, so it isn't coupled to a navigation version. */
type TabRoute = { key: string; name: string };

const TABS: Array<{ name: string; label: string; icon: TabIconName }> = [
  { name: 'index', label: 'Map', icon: 'map' },
  { name: 'explore', label: 'Explore', icon: 'explore' },
  { name: 'saved', label: 'Saved', icon: 'saved' },
  { name: 'settings', label: 'Settings', icon: 'settings' },
];

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false, tabBarHideOnKeyboard: true }}
      tabBar={(props) => <WaymarkTabBar {...props} />}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="explore" />
      <Tabs.Screen name="saved" />
      <Tabs.Screen name="settings" />
    </Tabs>
  );
}

/**
 * Custom tab bar: 74dp tall, translucent, and carrying the 1.5px gold keyline
 * along its top edge that every screen in the spec sits above.
 */
function WaymarkTabBar({ state, navigation }: BottomTabBarProps) {
  const c = useColors();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.bar,
        {
          borderTopColor: c.gold,
          height: NAV.height + insets.bottom,
          paddingBottom: insets.bottom,
          // Blur is a no-op on some Android devices, so a solid fallback sits
          // underneath rather than letting the map show through unreadably.
          backgroundColor: Platform.OS === 'android' ? c.navBg : 'transparent',
        },
      ]}
    >
      {Platform.OS !== 'android' && (
        <BlurView
          intensity={22}
          tint={theme === 'dark' ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />
      )}

      {state.routes.map((route: TabRoute, index: number) => {
        const meta = TABS.find((t) => t.name === route.name);
        if (!meta) return null;
        const focused = state.index === index;

        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={meta.label}
            onPress={() => {
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
            }}
            style={styles.tab}
          >
            <View style={{ opacity: focused ? 1 : NAV.inactiveOpacity }}>
              <TabIcon name={meta.icon} color={focused ? c.gold : c.ink2} />
            </View>
            <Text
              style={[
                styles.label,
                { color: focused ? c.gold : c.ink2, opacity: focused ? 1 : NAV.inactiveOpacity },
              ]}
            >
              {meta.label}
            </Text>
            <View
              style={[
                styles.dot,
                { backgroundColor: focused ? c.gold : 'transparent' },
              ]}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: NAV.keylineWidth,
    overflow: 'hidden',
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingTop: SPACE.sm,
  },
  label: {
    fontFamily: FONTS.bodyMedium,
    fontSize: TYPE.smallCaps,
    letterSpacing: TYPE.smallCaps * 0.1,
    textTransform: 'uppercase',
  },
  dot: {
    width: NAV.activeDotSize,
    height: NAV.activeDotSize,
    borderRadius: NAV.activeDotSize / 2,
    marginTop: 1,
  },
});
