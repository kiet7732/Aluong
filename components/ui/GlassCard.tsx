import React from 'react';
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { Radius } from '../../constants/theme';
import { useApp } from '../../context/AppContext';

interface GlassCardProps {
  children: React.ReactNode;
  intensity?: number;
  shadowColor?: string;
  style?: StyleProp<ViewStyle>;
  glassStyle?: StyleProp<ViewStyle>;
}

/**
 * Reusable Liquid Glass container combining subtle shadow/elevation with
 * theme-aware BlurView (automatically adapts `tint` for Light & Midnight Dark themes).
 */
export function GlassCard({
  children,
  intensity = Platform.OS === 'ios' ? 70 : 92,
  shadowColor,
  style,
  glassStyle,
}: GlassCardProps) {
  const { theme } = useApp();

  return (
    <View
      style={[
        styles.shadow,
        { shadowColor: shadowColor ?? theme.shadowColor },
        style,
      ]}
    >
      <BlurView
        intensity={intensity}
        tint={theme.isDark ? 'dark' : 'light'}
        style={[
          styles.glass,
          {
            backgroundColor: theme.glassBackground,
            borderColor: theme.glassBorder,
          },
          glassStyle,
        ]}
      >
        {children}
      </BlurView>
    </View>
  );
}

const styles = StyleSheet.create({
  shadow: {
    borderRadius: Radius.xxl,
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.14,
    shadowRadius: 28,
    elevation: 10,
  },
  glass: {
    borderRadius: Radius.xxl,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
});
