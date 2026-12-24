import { TAB_BAR_HEIGHT } from '../../constants/design';
import React, { useRef, useCallback } from 'react';
import { Text, View, TouchableOpacity, StyleSheet, Animated, Dimensions, Easing } from 'react-native';
import { Tabs, useFocusEffect } from 'expo-router';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Home, Lightbulb, Search, SlidersHorizontal, User } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Reanimated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { motion } from '../../constants/design';
import { useTheme } from '../../theme';


/** Tab routes with no button in the bar (the old Predictions screen). */
const HIDDEN_TABS = new Set(['notifications']);

// Shared ref — tab screens read this to determine slide-in direction
export const tabDirectionRef = { value: 0 };

// Hook: call inside any tab screen to get a translateX that animates on focus
export function useTabEntranceAnimation(): Animated.Value {
  const translateX = useRef(new Animated.Value(0)).current;

  useFocusEffect(
    useCallback(() => {
      const dir = tabDirectionRef.value;
      tabDirectionRef.value = 0;
      if (dir === 0) return;
      const W = Dimensions.get('window').width;
      translateX.setValue(dir * W);
      Animated.timing(translateX, {
        toValue: 0,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }, [])
  );

  return translateX;
}

/** Tab icon that springs up slightly when its tab becomes active. UI-thread only. */
function TabIcon({ focused, children }: { focused: boolean; children: React.ReactNode }) {
  const scale = useSharedValue(1);
  const first = useRef(true);
  React.useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (focused) scale.value = withSequence(withTiming(0.86, { duration: 80 }), withSpring(1, motion.springPop));
  }, [focused]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Reanimated.View style={style}>{children}</Reanimated.View>;
}

function CustomTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useTheme();
  const ACTIVE_COLOR = colors.brand;

  const bgColor = isDark ? '#0E0E0E' : '#FFFFFF';
  const separatorColor = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.10)';
  const inactiveColor = isDark ? 'rgba(255,255,255,0.40)' : 'rgba(0,0,0,0.35)';

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <View
        style={[
          styles.bar,
          {
            backgroundColor: bgColor,
            borderTopColor: separatorColor,
            paddingBottom: insets.bottom || 8,
            height: TAB_BAR_HEIGHT + (insets.bottom || 8),
          },
        ]}
        pointerEvents="auto"
      >
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          // Hidden routes stay navigable but get no button in the bar.
          if (HIDDEN_TABS.has(route.name)) return null;
          const isFocused = state.index === index;
          const color = isFocused ? ACTIVE_COLOR : inactiveColor;
          const title = options.title ?? route.name;

          const onPress = () => {
            if (!isFocused) {
              tabDirectionRef.value = index > state.index ? 1 : -1;
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            }
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          return (
            <TouchableOpacity
              key={route.key}
              onPress={onPress}
              style={styles.tab}
              activeOpacity={0.65}
              accessibilityRole="tab"
              accessibilityLabel={title}
              accessibilityState={{ selected: isFocused }}
            >
              <TabIcon focused={isFocused}>
                {options.tabBarIcon?.({ focused: isFocused, color, size: 24 })}
              </TabIcon>
              <Text maxFontSizeMultiplier={1.3} style={[styles.label, { color }]} numberOfLines={1}>
                {title}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  bar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 9,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 4,
    paddingBottom: 4,
  },
  label: {
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
});

export default function TabsLayout() {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Tabs
        tabBar={(props) => <CustomTabBar {...props} />}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.bg },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Feed',
            tabBarIcon: ({ color, size, focused }) => (
              <Home color={color} size={size} strokeWidth={focused ? 2.2 : 1.6} />
            ),
          }}
        />
        <Tabs.Screen
          name="ideas"
          options={{
            title: 'Ideas',
            tabBarIcon: ({ color, size, focused }) => (
              <Lightbulb color={color} size={size} strokeWidth={focused ? 2.2 : 1.6} />
            ),
          }}
        />
        <Tabs.Screen
          name="search"
          options={{
            title: 'Search',
            tabBarIcon: ({ color, size, focused }) => (
              <Search color={color} size={size} strokeWidth={focused ? 2.2 : 1.6} />
            ),
          }}
        />
        <Tabs.Screen
          name="curate"
          options={{
            title: 'Topics',
            tabBarIcon: ({ color, size, focused }) => (
              <SlidersHorizontal color={color} size={size} strokeWidth={focused ? 2.2 : 1.6} />
            ),
          }}
        />
        {/* Not in the bar: the old Predictions screen, kept only for links from older
            notifications. */}
        <Tabs.Screen name="notifications" options={{ href: null, title: 'Predictions' }} />
        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profile',
            tabBarIcon: ({ color, size, focused }) => (
              <User color={color} size={size} strokeWidth={focused ? 2.2 : 1.6} />
            ),
          }}
        />
      </Tabs>
    </View>
  );
}
