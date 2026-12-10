import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CheckCircle2, Clock } from 'lucide-react-native';
import { Spacing } from '../../constants/theme';
import { useApp } from '../../context/AppContext';
import { SalaryStatus } from '../../types/job';

interface PaymentStatusSelectorProps {
  value: SalaryStatus;
  onChange: (next: SalaryStatus) => void;
}

export function PaymentStatusSelector({
  value,
  onChange,
}: PaymentStatusSelectorProps) {
  const { theme } = useApp();

  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => onChange('UNPAID')}
        style={[
          styles.pillBtn,
          {
            borderColor:
              value === 'UNPAID' ? theme.statusUnpaid : theme.outlineVariant,
            backgroundColor:
              value === 'UNPAID'
                ? theme.statusUnpaidBg
                : theme.surfaceContainerLow,
          },
        ]}
      >
        <Clock
          size={14}
          color={value === 'UNPAID' ? theme.statusUnpaid : theme.onSurfaceVariant}
          strokeWidth={2.4}
        />
        <Text
          numberOfLines={1}
          style={[
            styles.pillText,
            {
              color:
                value === 'UNPAID'
                  ? theme.statusUnpaid
                  : theme.onSurfaceVariant,
            },
          ]}
        >
          Chưa nhận
        </Text>
      </Pressable>

      <Pressable
        onPress={() => onChange('PAID')}
        style={[
          styles.pillBtn,
          {
            borderColor:
              value === 'PAID' ? theme.statusPaid : theme.outlineVariant,
            backgroundColor:
              value === 'PAID'
                ? theme.statusPaidBg
                : theme.surfaceContainerLow,
          },
        ]}
      >
        <CheckCircle2
          size={14}
          color={value === 'PAID' ? theme.statusPaid : theme.onSurfaceVariant}
          strokeWidth={2.4}
        />
        <Text
          numberOfLines={1}
          style={[
            styles.pillText,
            {
              color:
                value === 'PAID' ? theme.statusPaid : theme.onSurfaceVariant,
            },
          ]}
        >
          Đã nhận
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  pillBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
