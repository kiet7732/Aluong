import React from 'react';
import {
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { Radius } from '../../constants/theme';
import { useApp } from '../../context/AppContext';

interface AppInputProps extends TextInputProps {
  label?: string;
  rightBadge?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
}

/**
 * Reusable theme-aware form input with optional uppercase label and right badge.
 */
export function AppInput({
  label,
  rightBadge,
  containerStyle,
  style,
  ...inputProps
}: AppInputProps) {
  const { theme } = useApp();

  return (
    <View style={[styles.field, containerStyle]}>
      {(label || rightBadge) && (
        <View style={styles.labelRow}>
          {label && (
            <Text style={[styles.label, { color: theme.outline }]}>
              {label}
            </Text>
          )}
          {rightBadge}
        </View>
      )}
      <TextInput
        placeholderTextColor={theme.outline}
        {...inputProps}
        style={[
          styles.input,
          {
            color: theme.onSurface,
            backgroundColor: theme.surfaceContainerLow,
            borderColor: theme.outlineVariant,
          },
          style,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  input: {
    height: 44,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
    fontWeight: '600',
  },
});
