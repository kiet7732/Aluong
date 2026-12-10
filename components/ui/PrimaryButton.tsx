import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Radius } from '../../constants/theme';
import { useApp } from '../../context/AppContext';

interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  isLoading?: boolean;
  loadingLabel?: string;
  icon?: React.ReactNode;
  variant?: 'primary' | 'secondary';
  style?: StyleProp<ViewStyle>;
}

/**
 * Reusable Primary (LinearGradient) and Secondary (Surface) action button with loading state.
 */
export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  isLoading = false,
  loadingLabel,
  icon,
  variant = 'primary',
  style,
}: PrimaryButtonProps) {
  const { theme } = useApp();

  if (variant === 'secondary') {
    return (
      <Pressable
        disabled={disabled || isLoading}
        onPress={onPress}
        style={({ pressed }) => [
          styles.secondaryBtn,
          {
            backgroundColor: theme.surfaceContainerLow,
            borderColor: theme.outlineVariant,
          },
          pressed && { opacity: 0.88 },
          style,
        ]}
      >
        {icon}
        <Text
          style={[styles.btnText, { color: theme.onSurfaceVariant }]}
        >
          {label}
        </Text>
      </Pressable>
    );
  }

  return (
    <Pressable
      disabled={disabled || isLoading}
      onPress={onPress}
      style={({ pressed }) => [pressed && { opacity: 0.9 }, style]}
    >
      <LinearGradient
        colors={theme.buttonGradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.primaryBtn}
      >
        {isLoading ? (
          <>
            <ActivityIndicator size="small" color={theme.onPrimary} />
            <Text style={[styles.btnText, { color: theme.onPrimary }]}>
              {loadingLabel ?? label}
            </Text>
          </>
        ) : (
          <>
            {icon}
            <Text style={[styles.btnText, { color: theme.onPrimary }]}>
              {label}
            </Text>
          </>
        )}
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  primaryBtn: {
    height: 46,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  secondaryBtn: {
    height: 46,
    borderRadius: Radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  btnText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
});
