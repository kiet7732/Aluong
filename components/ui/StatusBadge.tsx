import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { CheckCircle2 } from 'lucide-react-native';
import { Radius } from '../../constants/theme';
import { useApp } from '../../context/AppContext';

export type BadgeVariant = 'PAID' | 'UNPAID' | 'PACKAGE' | 'SHIFT';

interface StatusBadgeProps {
  variant: BadgeVariant;
  label?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Reusable pill badge for payment status (`PAID` / `UNPAID`) and salary mode (`Trọn gói` / `Theo ca`).
 */
export function StatusBadge({ variant, label, style }: StatusBadgeProps) {
  const { theme } = useApp();

  if (variant === 'PAID') {
    return (
      <View
        style={[
          styles.pill,
          { backgroundColor: theme.statusPaidBg },
          style,
        ]}
      >
        <CheckCircle2 size={11} color={theme.statusPaid} />
        <Text style={[styles.text, { color: theme.statusPaid }]}>
          {label ?? 'Đã nhận'}
        </Text>
      </View>
    );
  }

  if (variant === 'UNPAID') {
    return (
      <View
        style={[
          styles.pill,
          { backgroundColor: theme.statusUnpaidBg },
          style,
        ]}
      >
        <Text style={[styles.text, { color: theme.statusUnpaid }]}>
          {label ?? 'Chưa nhận'}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor:
            variant === 'PACKAGE'
              ? theme.tertiaryFixed
              : theme.surfaceContainerLow,
        },
        style,
      ]}
    >
      <Text
        style={[
          styles.text,
          {
            color:
              variant === 'PACKAGE'
                ? theme.onTertiaryFixed
                : theme.onSurfaceVariant,
          },
        ]}
      >
        {label ?? (variant === 'PACKAGE' ? 'Trọn gói' : 'Theo ca')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  text: {
    fontSize: 10.5,
    fontWeight: '700',
  },
});
