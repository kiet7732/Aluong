import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Info } from 'lucide-react-native';
import { Radius, Spacing, Typography } from '../../constants/theme';
import { useApp } from '../../context/AppContext';
import { Job } from '../../types/job';
import { formatVnd, formatVndInput } from '../../utils/formatters';

export type SalaryBasis = 'shift' | 'day' | 'package';

export function inferSalaryBasis(
  job: Pick<Job, 'isPackageSalary' | 'totalDays'>
): SalaryBasis {
  if (!job.isPackageSalary) return 'shift';
  return job.totalDays <= 1 ? 'day' : 'package';
}

interface SalaryBasisEditorProps {
  salaryBasis: SalaryBasis;
  dailyPayInput: number;
  payPerShift: number;
  grandTotal: number;
  shiftCount: number;
  totalDays: number;
  onSelectBasis: (next: SalaryBasis) => void;
  onChangeAmount: (digits: number) => void;
}

const BASIS_OPTIONS: readonly { key: SalaryBasis; label: string }[] = [
  { key: 'shift', label: 'Theo ca' },
  { key: 'day', label: 'Theo ngày' },
  { key: 'package', label: 'Trọn gói' },
];

export function SalaryBasisEditor({
  salaryBasis,
  dailyPayInput,
  payPerShift,
  grandTotal,
  shiftCount,
  totalDays,
  onSelectBasis,
  onChangeAmount,
}: SalaryBasisEditorProps) {
  const { theme } = useApp();

  const inputValue = formatVndInput(
    salaryBasis === 'day'
      ? dailyPayInput
      : salaryBasis === 'package'
        ? grandTotal
        : payPerShift
  );

  const labelText =
    salaryBasis === 'day'
      ? 'TIỀN LƯƠNG CẢ NGÀY'
      : salaryBasis === 'package'
        ? 'LƯƠNG TRỌN GÓI'
        : 'ĐƠN GIÁ MỖI CA';

  const formulaText =
    salaryBasis === 'day'
      ? `${formatVnd(dailyPayInput)}/ngày (${shiftCount} ca) × ${totalDays} ngày = ${formatVnd(grandTotal)}`
      : salaryBasis === 'package'
        ? `Trọn gói ${formatVnd(grandTotal)} cho ${totalDays} ngày`
        : `${formatVnd(payPerShift)}/ca × ${shiftCount} ca × ${totalDays} ngày = ${formatVnd(grandTotal)}`;

  return (
    <View
      style={[
        styles.box,
        {
          backgroundColor: theme.surfaceContainerLow,
          borderColor: theme.isDark ? theme.outlineVariant : theme.primaryFixed,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <Text
          numberOfLines={1}
          style={[styles.label, { color: theme.primary }]}
        >
          {labelText}
        </Text>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
          style={[styles.totalPreview, { color: theme.primaryContainer }]}
        >
          Tổng: {formatVnd(grandTotal)}
        </Text>
      </View>

      {/* 3-Mode Salary Basis Selector: Theo ca | Theo ngày | Trọn gói */}
      <View
        style={[
          styles.basisBar,
          {
            backgroundColor: theme.surfaceContainer,
            borderColor: theme.outlineVariant,
          },
        ]}
      >
        {BASIS_OPTIONS.map((opt) => {
          const active = salaryBasis === opt.key;
          return (
            <Pressable
              key={opt.key}
              onPress={() => onSelectBasis(opt.key)}
              style={[
                styles.basisPill,
                active && {
                  backgroundColor: theme.isDark
                    ? theme.primaryFixed
                    : theme.surfaceContainerLowest,
                  borderColor: theme.isDark
                    ? theme.primary
                    : theme.primaryFixed,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                style={[
                  styles.basisText,
                  {
                    color: active ? theme.primary : theme.onSurfaceVariant,
                    fontWeight: active ? '800' : '600',
                  },
                ]}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Formatted VND Input with inline đ suffix */}
      <View
        style={[
          styles.inputWrap,
          {
            backgroundColor: theme.surfaceContainerLowest,
            borderColor: theme.outlineVariant,
          },
        ]}
      >
        <TextInput
          keyboardType="numeric"
          selectTextOnFocus
          value={inputValue}
          placeholder="0"
          placeholderTextColor={theme.outline}
          onChangeText={(text) => {
            const digits = Number(text.replace(/[^\d]/g, '').slice(0, 9)) || 0;
            onChangeAmount(digits);
          }}
          style={[styles.inputClean, { color: theme.onSurface }]}
        />
        <Text
          style={[styles.currencySuffix, { color: theme.onSurfaceVariant }]}
        >
          đ
        </Text>
      </View>

      <Text style={[styles.formula, { color: theme.onSurfaceVariant }]}>
        {formulaText}
      </Text>

      {salaryBasis === 'shift' && shiftCount >= 2 && payPerShift > 0 && (
        <Pressable
          onPress={() => onSelectBasis('day')}
          style={[
            styles.hintBanner,
            {
              backgroundColor: theme.surfaceContainerLowest,
              borderColor: theme.primaryFixed,
            },
          ]}
        >
          <Info size={13} color={theme.primary} />
          <Text style={[styles.hintText, { color: theme.onSurfaceVariant }]}>
            Nếu{' '}
            <Text style={{ color: theme.onSurface, fontWeight: '700' }}>
              {formatVnd(payPerShift)}
            </Text>{' '}
            đã gồm cả {shiftCount} ca, chạm để đổi sang{' '}
            <Text style={{ color: theme.primary, fontWeight: '800' }}>
              Theo ngày
            </Text>
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: Typography.micro,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  totalPreview: {
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  basisBar: {
    flexDirection: 'row',
    borderRadius: Radius.sm,
    borderWidth: 1,
    padding: 3,
    gap: Spacing.xs,
  },
  basisPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  basisText: {
    fontSize: Typography.caption,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1.25,
    paddingHorizontal: Spacing.md,
    height: 46,
  },
  inputClean: {
    flex: 1,
    fontSize: Typography.titleLg,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
  },
  currencySuffix: {
    fontSize: 15,
    fontWeight: '800',
    marginLeft: 6,
  },
  formula: {
    fontSize: Typography.caption,
  },
  hintBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: Radius.sm,
    borderWidth: 1,
  },
  hintText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 15,
  },
});
