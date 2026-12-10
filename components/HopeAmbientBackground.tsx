import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Easing,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { usePathname } from 'expo-router';
import { ThemeId } from '../constants/themes';
import { useApp } from '../context/AppContext';

interface AmbientPalette {
  orbPrimary: string;
  orbPrimaryOuterOpacity: number;
  orbPrimaryInnerOpacity: number;
  orbSecondary: string;
  orbSecondaryOuterOpacity: number;
  orbSecondaryInnerOpacity: number;
  sparkPrimary: string;
  sparkSecondary: string;
  sparkPeakOpacity: number;
  sparkHaloOpacity: number;
}

const AMBIENT_PALETTES: Record<ThemeId, AmbientPalette> = {
  sunrise: {
    orbPrimary: '#F97316',
    orbPrimaryOuterOpacity: 0.11,
    orbPrimaryInnerOpacity: 0.18,
    orbSecondary: '#F59E0B',
    orbSecondaryOuterOpacity: 0.1,
    orbSecondaryInnerOpacity: 0.16,
    sparkPrimary: '#EA580C',
    sparkSecondary: '#F59E0B',
    sparkPeakOpacity: 0.65,
    sparkHaloOpacity: 0.24,
  },
  emerald: {
    orbPrimary: '#10B981',
    orbPrimaryOuterOpacity: 0.11,
    orbPrimaryInnerOpacity: 0.17,
    orbSecondary: '#14B8A6',
    orbSecondaryOuterOpacity: 0.09,
    orbSecondaryInnerOpacity: 0.15,
    sparkPrimary: '#059669',
    sparkSecondary: '#10B981',
    sparkPeakOpacity: 0.62,
    sparkHaloOpacity: 0.23,
  },
  sky: {
    orbPrimary: '#0EA5E9',
    orbPrimaryOuterOpacity: 0.11,
    orbPrimaryInnerOpacity: 0.17,
    orbSecondary: '#6366F1',
    orbSecondaryOuterOpacity: 0.09,
    orbSecondaryInnerOpacity: 0.14,
    sparkPrimary: '#0284C7',
    sparkSecondary: '#38BDF8',
    sparkPeakOpacity: 0.62,
    sparkHaloOpacity: 0.23,
  },
  midnight: {
    orbPrimary: '#3B82F6',
    orbPrimaryOuterOpacity: 0.14,
    orbPrimaryInnerOpacity: 0.23,
    orbSecondary: '#8B5CF6',
    orbSecondaryOuterOpacity: 0.12,
    orbSecondaryInnerOpacity: 0.2,
    sparkPrimary: '#60A5FA',
    sparkSecondary: '#A78BFA',
    sparkPeakOpacity: 0.78,
    sparkHaloOpacity: 0.28,
  },
};

interface SparkConfig {
  id: string;
  xRatio: number;
  size: number;
  durationMs: number;
  delayMs: number;
  driftX: number;
  useSecondaryColor: boolean;
}

const SPARKS: readonly SparkConfig[] = [
  { id: 's1', xRatio: 0.1, size: 9.5, durationMs: 9200, delayMs: 0, driftX: 26, useSecondaryColor: false },
  { id: 's2', xRatio: 0.27, size: 12.5, durationMs: 11600, delayMs: 1700, driftX: -28, useSecondaryColor: true },
  { id: 's3', xRatio: 0.46, size: 9, durationMs: 8800, delayMs: 3400, driftX: 24, useSecondaryColor: false },
  { id: 's4', xRatio: 0.64, size: 13.5, durationMs: 12200, delayMs: 900, driftX: -26, useSecondaryColor: true },
  { id: 's5', xRatio: 0.81, size: 11, durationMs: 10200, delayMs: 2600, driftX: 22, useSecondaryColor: false },
  { id: 's6', xRatio: 0.92, size: 10, durationMs: 11000, delayMs: 4500, driftX: -22, useSecondaryColor: true },
];

interface HopeAmbientBackgroundProps {
  /** Optional override when mounted on a transparent vs surface-backed container */
  showBaseSurface?: boolean;
  /** Pauses hidden tab animations when a stack screen like /jobs-list covers it */
  routeScope?: 'tabs' | 'stack';
}

/**
 * Ultra-lightweight GPU-accelerated ambient background ("Ánh Bình Minh & Hạt Hi Vọng Vươn Lên").
 * Resource optimizations:
 * - `React.memo` prevents parent screen re-renders from touching animation layers
 * - 100% `useNativeDriver: true` + `renderToHardwareTextureAndroid` / `shouldRasterizeIOS`
 * - Auto-pauses when: app is backgrounded (`AppState`), route is unfocused (`useIsFocused`),
 *   a heavy bottom sheet/modal is open, or system Reduce Motion is enabled
 */
export const HopeAmbientBackground = memo(function HopeAmbientBackground({
  showBaseSurface = false,
  routeScope = 'stack',
}: HopeAmbientBackgroundProps) {
  const {
    theme,
    themeId,
    ambientEffectsEnabled,
    isAiSheetOpen,
    selectedJob,
    isSettingsOpen,
  } = useApp();
  const pathname = usePathname();
  const isScreenFocused =
    routeScope === 'tabs'
      ? pathname !== '/jobs-list' && pathname !== '/login'
      : true;
  const { width, height } = useWindowDimensions();
  const palette = AMBIENT_PALETTES[themeId] ?? AMBIENT_PALETTES.sunrise;
  const [reduceMotion, setReduceMotion] = useState(false);
  const [isAppActive, setIsAppActive] = useState(
    AppState.currentState === 'active'
  );

  const orb1Anim = useRef(new Animated.Value(0)).current;
  const orb2Anim = useRef(new Animated.Value(0)).current;
  const sparkAnims = useRef(SPARKS.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});
    const motionSub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(Boolean(enabled));
      }
    );
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      setIsAppActive(nextState === 'active');
    });
    return () => {
      mounted = false;
      motionSub.remove();
      appStateSub.remove();
    };
  }, []);

  const isOverlayOpen =
    isAiSheetOpen || Boolean(selectedJob) || isSettingsOpen;
  const shouldAnimate =
    ambientEffectsEnabled &&
    !reduceMotion &&
    isAppActive &&
    isScreenFocused &&
    !isOverlayOpen;

  useEffect(() => {
    if (!shouldAnimate) {
      // Clear sparks to invisible (opacity 0) so no frozen dot ever lingers behind/after a modal
      sparkAnims.forEach((v) => v.setValue(0));
      if (!ambientEffectsEnabled || reduceMotion) {
        orb1Anim.setValue(0);
        orb2Anim.setValue(0);
      }
      return;
    }

    const runningLoops: Animated.CompositeAnimation[] = [];
    const delayTimers: ReturnType<typeof setTimeout>[] = [];

    const orb1Loop = Animated.loop(
      Animated.sequence([
        Animated.timing(orb1Anim, {
          toValue: 1,
          duration: 7500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(orb1Anim, {
          toValue: 0,
          duration: 7500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    orb1Loop.start();
    runningLoops.push(orb1Loop);

    const orb2Loop = Animated.loop(
      Animated.sequence([
        Animated.timing(orb2Anim, {
          toValue: 1,
          duration: 9500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(orb2Anim, {
          toValue: 0,
          duration: 9500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    orb2Loop.start();
    runningLoops.push(orb2Loop);

    SPARKS.forEach((cfg, idx) => {
      const animVal = sparkAnims[idx];
      const launchSpark = () => {
        animVal.setValue(0);
        const loop = Animated.loop(
          Animated.timing(animVal, {
            toValue: 1,
            duration: cfg.durationMs,
            easing: Easing.linear,
            useNativeDriver: true,
          })
        );
        loop.start();
        runningLoops.push(loop);
      };

      if (cfg.delayMs > 0) {
        const timer = setTimeout(launchSpark, cfg.delayMs);
        delayTimers.push(timer);
      } else {
        launchSpark();
      }
    });

    return () => {
      delayTimers.forEach((t) => clearTimeout(t));
      runningLoops.forEach((loop) => loop.stop());
    };
  }, [shouldAnimate, ambientEffectsEnabled, reduceMotion, orb1Anim, orb2Anim, sparkAnims]);

  const layout = useMemo(() => {
    const safeW = Math.max(300, width);
    const safeH = Math.max(360, height);
    const orb1Size = Math.round(Math.min(Math.max(safeW * 0.92, 300), 460));
    const orb2Size = Math.round(Math.min(Math.max(safeW * 0.82, 260), 410));
    return {
      safeW,
      safeH,
      orb1Size,
      orb2Size,
      travelY: Math.round(safeH * 0.94),
    };
  }, [width, height]);

  const orb1TranslateX = orb1Anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -36],
  });
  const orb1TranslateY = orb1Anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 34],
  });
  const orb1Scale = orb1Anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1.15],
  });

  const orb2TranslateX = orb2Anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 38],
  });
  const orb2TranslateY = orb2Anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -36],
  });
  const orb2Scale = orb2Anim.interpolate({
    inputRange: [0, 1],
    outputRange: [1.12, 0.92],
  });

  if (!ambientEffectsEnabled) {
    return null;
  }

  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        styles.root,
        showBaseSurface ? { backgroundColor: theme.surface } : null,
      ]}
    >
      {/* Layer 1A: Top-Right Ambient Dawn Orb (hardware-textured on Android/iOS) */}
      <Animated.View
        renderToHardwareTextureAndroid
        shouldRasterizeIOS
        style={[
          styles.orbWrap,
          {
            width: layout.orb1Size,
            height: layout.orb1Size,
            borderRadius: layout.orb1Size / 2,
            top: -layout.orb1Size * 0.24,
            right: -layout.orb1Size * 0.24,
            transform: [
              { translateX: orb1TranslateX },
              { translateY: orb1TranslateY },
              { scale: orb1Scale },
            ],
          },
        ]}
      >
        <View
          style={[
            styles.orbRing,
            {
              backgroundColor: palette.orbPrimary,
              opacity: palette.orbPrimaryOuterOpacity,
              borderRadius: layout.orb1Size / 2,
            },
          ]}
        />
        <View
          style={[
            styles.orbInner,
            {
              width: layout.orb1Size * 0.62,
              height: layout.orb1Size * 0.62,
              borderRadius: (layout.orb1Size * 0.62) / 2,
              backgroundColor: palette.orbPrimary,
              opacity: palette.orbPrimaryInnerOpacity,
            },
          ]}
        />
      </Animated.View>

      {/* Layer 1B: Bottom-Left Ambient Dawn Orb (hardware-textured on Android/iOS) */}
      <Animated.View
        renderToHardwareTextureAndroid
        shouldRasterizeIOS
        style={[
          styles.orbWrap,
          {
            width: layout.orb2Size,
            height: layout.orb2Size,
            borderRadius: layout.orb2Size / 2,
            bottom: -layout.orb2Size * 0.2,
            left: -layout.orb2Size * 0.26,
            transform: [
              { translateX: orb2TranslateX },
              { translateY: orb2TranslateY },
              { scale: orb2Scale },
            ],
          },
        ]}
      >
        <View
          style={[
            styles.orbRing,
            {
              backgroundColor: palette.orbSecondary,
              opacity: palette.orbSecondaryOuterOpacity,
              borderRadius: layout.orb2Size / 2,
            },
          ]}
        />
        <View
          style={[
            styles.orbInner,
            {
              width: layout.orb2Size * 0.6,
              height: layout.orb2Size * 0.6,
              borderRadius: (layout.orb2Size * 0.6) / 2,
              backgroundColor: palette.orbSecondary,
              opacity: palette.orbSecondaryInnerOpacity,
            },
          ]}
        />
      </Animated.View>

      {/* Layer 2: 6 Rising Hope Sparks (hidden gracefully when Reduce Motion is enabled) */}
      {!reduceMotion &&
        SPARKS.map((cfg, idx) => {
          const progress = sparkAnims[idx];
          const translateY = progress.interpolate({
            inputRange: [0, 1],
            outputRange: [0, -layout.travelY],
          });
          const translateX = progress.interpolate({
            inputRange: [0, 0.35, 0.7, 1],
            outputRange: [0, cfg.driftX, -cfg.driftX * 0.5, cfg.driftX * 0.75],
          });
          const opacity = progress.interpolate({
            inputRange: [0, 0.14, 0.55, 0.86, 1],
            outputRange: [
              0,
              palette.sparkPeakOpacity,
              palette.sparkPeakOpacity,
              palette.sparkPeakOpacity * 0.55,
              0,
            ],
          });
          const scale = progress.interpolate({
            inputRange: [0, 0.25, 0.8, 1],
            outputRange: [0.65, 1.08, 0.95, 0.55],
          });

          const color = cfg.useSecondaryColor
            ? palette.sparkSecondary
            : palette.sparkPrimary;
          const haloSize = cfg.size * 3.2;

          return (
            <Animated.View
              key={cfg.id}
              renderToHardwareTextureAndroid
              shouldRasterizeIOS
              style={[
                styles.sparkWrap,
                {
                  left: Math.round(layout.safeW * cfg.xRatio - haloSize / 2),
                  bottom: 24,
                  width: haloSize,
                  height: haloSize,
                  opacity,
                  transform: [{ translateY }, { translateX }, { scale }],
                },
              ]}
            >
              <View
                style={{
                  position: 'absolute',
                  width: haloSize,
                  height: haloSize,
                  borderRadius: haloSize / 2,
                  backgroundColor: color,
                  opacity:
                    palette.sparkHaloOpacity /
                    Math.max(0.2, palette.sparkPeakOpacity),
                }}
              />
              <View
                style={{
                  width: cfg.size,
                  height: cfg.size,
                  borderRadius: cfg.size / 2,
                  backgroundColor: color,
                }}
              />
            </Animated.View>
          );
        })}
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    overflow: 'hidden',
  },
  orbWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbRing: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  orbInner: {
    position: 'absolute',
  },
  sparkWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
