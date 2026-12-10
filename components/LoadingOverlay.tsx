import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Sparkles } from 'lucide-react-native';
import { useApp } from '../context/AppContext';

const SPLASH_LOGO = require('../assets/images/splash-icon.png');

interface LoadingOverlayProps {
  visible: boolean;
  message?: string;
  subtitle?: string;
}

export function LoadingOverlay({
  visible,
  message = 'Đang tải dữ liệu...',
  subtitle = 'Lịch làm & Nhận lương thông minh',
}: LoadingOverlayProps) {
  const { theme } = useApp();
  const [shouldRender, setShouldRender] = useState(visible);

  const fadeAnim = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const spinAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setShouldRender(true);
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setShouldRender(false);
        }
      });
    }
  }, [visible, fadeAnim]);

  useEffect(() => {
    if (!shouldRender) return;

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.06,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.96,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    const spinLoop = Animated.loop(
      Animated.timing(spinAnim, {
        toValue: 1,
        duration: 1400,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    pulseLoop.start();
    spinLoop.start();

    return () => {
      pulseLoop.stop();
      spinLoop.stop();
    };
  }, [shouldRender, pulseAnim, spinAnim]);

  if (!shouldRender) return null;

  const spinInterpolate = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[styles.overlay, { opacity: fadeAnim }]}
    >
      {/* Soft Pastel Background Blending Sunrise & Emerald Tones */}
      <LinearGradient
        colors={['#FAF9F6', theme.surface, theme.surfaceContainerLow]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <BlurView
        intensity={Platform.OS === 'ios' ? 45 : 70}
        tint="light"
        style={styles.blurContainer}
      >
        <View style={styles.centerContent}>
          {/* Animated Pulsing Money Gun Logo */}
          <View
            style={[
              styles.logoGlowRing,
              {
                backgroundColor: theme.surfaceContainerLowest,
                borderColor: theme.primaryFixed,
                shadowColor: theme.shadowColor,
              },
            ]}
          >
            <Animated.Image
              source={SPLASH_LOGO}
              resizeMode="contain"
              style={[
                styles.logoImage,
                { transform: [{ scale: pulseAnim }] },
              ]}
            />
          </View>

          {/* App Title & Subtitle */}
          <Text style={[styles.appTitle, { color: theme.primary }]}>
            NextStep
          </Text>
          <Text
            style={[styles.appSubtitle, { color: theme.onSurfaceVariant }]}
          >
            {subtitle}
          </Text>

          {/* Rotating Circular Progress / Sparkle Track */}
          <View style={styles.loaderSection}>
            <View style={styles.spinnerWrap}>
              <Animated.View
                style={[
                  styles.spinnerTrack,
                  {
                    borderColor: theme.primaryFixed,
                    borderTopColor: theme.primaryContainer,
                    borderRightColor: theme.tertiaryContainer,
                    transform: [{ rotate: spinInterpolate }],
                  },
                ]}
              />
              <Sparkles
                size={15}
                color={theme.primaryContainer}
                strokeWidth={2.2}
              />
            </View>
            <Text
              style={[styles.loadingText, { color: theme.onSurfaceVariant }]}
            >
              {message}
            </Text>
          </View>
        </View>
      </BlurView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 999,
  },
  blurContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  centerContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoGlowRing: {
    width: 156,
    height: 156,
    borderRadius: 40,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 14,
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.2,
    shadowRadius: 28,
    elevation: 12,
  },
  logoImage: {
    width: 124,
    height: 124,
    borderRadius: 28,
  },
  appTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginTop: 22,
  },
  appSubtitle: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: 4,
  },
  loaderSection: {
    alignItems: 'center',
    marginTop: 34,
    gap: 10,
  },
  spinnerWrap: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  spinnerTrack: {
    position: 'absolute',
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 3,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
