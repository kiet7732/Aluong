import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import {
  CalendarDays,
  LayoutGrid,
  Sparkles,
  Wallet,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';

interface TabRoute {
  key: string;
  name: string;
}

interface LiquidGlassTabBarProps {
  state: {
    index: number;
    routes: TabRoute[];
  };
  navigateToTab?: (routeKey: string) => void;
  navigation?: {
    emit: (event: {
      type: 'tabPress';
      target: string;
      canPreventDefault: boolean;
    }) => { defaultPrevented?: boolean };
    navigate: (name: string) => void;
  };
}

const TAB_META: Record<
  string,
  {
    label: string;
    Icon: React.ComponentType<{
      size?: number;
      color?: string;
      strokeWidth?: number;
    }>;
  }
> = {
  index: { label: 'Tổng quan', Icon: LayoutGrid },
  calendar: { label: 'Lịch', Icon: CalendarDays },
  stats: { label: 'Thu nhập', Icon: Wallet },
};

export function LiquidGlassTabBar({
  state,
  navigateToTab,
  navigation,
}: LiquidGlassTabBarProps) {
  const { theme, openAiSheet } = useApp();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isCompact = width < 380;
  const barHeight = isCompact ? 58 : 64;
  const bottomOffset =
    Platform.OS === 'ios'
      ? Math.max(insets.bottom, 24)
      : Math.max(insets.bottom, 18);

  const visibleRoutes = useMemo(
    () => state.routes.filter((r) => Boolean(TAB_META[r.name])),
    [state.routes]
  );
  const activeRouteKey = state.routes[state.index]?.key;
  const activeVisibleIndex = Math.max(
    0,
    visibleRoutes.findIndex((r) => r.key === activeRouteKey)
  );

  const [pillWidth, setPillWidth] = useState(0);
  const PILL_PADDING = 5;
  const slotWidth =
    pillWidth > PILL_PADDING * 2 && visibleRoutes.length > 0
      ? (pillWidth - PILL_PADDING * 2) / visibleRoutes.length
      : 0;

  const indicatorX = useRef(new Animated.Value(0)).current;
  const hasInitializedRef = useRef(false);

  useEffect(() => {
    if (slotWidth <= 0) return;
    const targetX = activeVisibleIndex * slotWidth;
    if (!hasInitializedRef.current) {
      hasInitializedRef.current = true;
      indicatorX.setValue(targetX);
      return;
    }
    Animated.spring(indicatorX, {
      toValue: targetX,
      useNativeDriver: true,
      damping: 20,
      stiffness: 240,
      mass: 0.72,
    }).start();
  }, [activeVisibleIndex, slotWidth, indicatorX]);

  const handlePillLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - pillWidth) > 1) {
      setPillWidth(w);
    }
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: bottomOffset }]}
    >
      <View style={[styles.row, { gap: isCompact ? 8 : 10 }]}>
        {/* Left Pill Container (~76% width, full pill borderRadius: 999) */}
        <View
          onLayout={handlePillLayout}
          style={[
            styles.pillShadow,
            { height: barHeight, shadowColor: theme.shadowColor },
          ]}
        >
          <BlurView
            intensity={65}
            tint={theme.isDark ? 'dark' : 'light'}
            style={[
              styles.pillBlur,
              {
                backgroundColor: theme.glassBackground,
                borderColor: theme.glassBorder,
              },
            ]}
          >
            {/* 60fps Spring-Animated Sliding Active Pill Indicator */}
            {slotWidth > 0 && (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.activeIndicator,
                  {
                    width: slotWidth,
                    backgroundColor: theme.primaryFixed,
                    transform: [{ translateX: indicatorX }],
                  },
                ]}
              />
            )}

            {visibleRoutes.map((route) => {
              const meta = TAB_META[route.name];
              if (!meta) return null;
              const isFocused = route.key === activeRouteKey;
              const { Icon, label } = meta;

              const onPress = () => {
                if (isFocused) return;
                if (navigateToTab) {
                  navigateToTab(route.key);
                  return;
                }
                if (navigation) {
                  const event = navigation.emit({
                    type: 'tabPress',
                    target: route.key,
                    canPreventDefault: true,
                  });
                  if (!event.defaultPrevented) {
                    navigation.navigate(route.name);
                  }
                }
              };

              return (
                <Pressable
                  key={route.key}
                  accessibilityRole="button"
                  accessibilityState={isFocused ? { selected: true } : {}}
                  accessibilityLabel={label}
                  onPress={onPress}
                  style={({ pressed }) => [
                    styles.tabItem,
                    pressed && styles.pressed,
                  ]}
                >
                  <Icon
                    size={isFocused ? 21 : 19}
                    strokeWidth={isFocused ? 2.5 : 2}
                    color={isFocused ? theme.primary : theme.onSurfaceVariant}
                  />
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                    style={[
                      styles.tabLabel,
                      {
                        color: isFocused
                          ? theme.primary
                          : theme.onSurfaceVariant,
                        fontWeight: isFocused ? '700' : '500',
                      },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </BlurView>
        </View>

        {/* Right Detached Circular AI Button (1:1 circle, 64px height, frosted BlurView + 1.5px theme border) */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tạo lịch nhanh với AI"
          onPress={() => openAiSheet()}
          style={({ pressed }) => [
            styles.aiButtonOuter,
            {
              width: barHeight,
              height: barHeight,
              shadowColor: theme.shadowColor,
            },
            pressed && styles.aiPressed,
          ]}
        >
          <BlurView
            intensity={65}
            tint={theme.isDark ? 'dark' : 'light'}
            style={[
              styles.aiButtonGlass,
              {
                backgroundColor: theme.glassBackground,
                borderColor: theme.primaryContainer,
              },
            ]}
          >
            <View
              style={[
                styles.aiGlowInner,
                { backgroundColor: `${theme.primaryContainer}20` },
              ]}
            >
              <Sparkles
                size={25}
                color={theme.primaryContainer}
                strokeWidth={2.2}
              />
            </View>
          </BlurView>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 50,
    alignItems: 'center',
  },
  row: {
    width: '100%',
    maxWidth: 440,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  pillShadow: {
    flex: 1,
    height: 64,
    borderRadius: 999,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 10,
  },
  pillBlur: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 5,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    overflow: 'hidden',
    position: 'relative',
  },
  activeIndicator: {
    position: 'absolute',
    top: 5,
    bottom: 5,
    left: 5,
    borderRadius: 999,
  },
  tabItem: {
    flex: 1,
    height: '100%',
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tabLabel: {
    fontSize: 10,
    letterSpacing: 0.2,
  },
  pressed: {
    opacity: 0.82,
  },
  aiButtonOuter: {
    width: 64,
    height: 64,
    borderRadius: 999,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 12,
  },
  aiPressed: {
    transform: [{ scale: 0.93 }],
  },
  aiButtonGlass: {
    width: '100%',
    height: '100%',
    borderRadius: 999,
    borderWidth: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.76)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  aiGlowInner: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
