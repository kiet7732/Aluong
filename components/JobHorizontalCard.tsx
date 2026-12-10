import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { CheckCircle2, ChevronRight, Clock, Image as ImageIcon } from 'lucide-react-native';
import { useApp } from '../context/AppContext';
import { Job } from '../types/job';
import {
  formatDateRangeShort,
  formatShiftsSummary,
  formatVnd,
} from '../utils/formatters';
import { diffInCalendarDays } from '../utils/jobCalculator';

interface JobHorizontalCardProps {
  job: Job;
  onPress: (job: Job) => void;
  variant?: 'upcoming' | 'unpaid' | 'paid';
  showNotePreview?: boolean;
}

export const JobHorizontalCard = React.memo(function JobHorizontalCard({
  job,
  onPress,
  variant = 'upcoming',
  showNotePreview = false,
}: JobHorizontalCardProps) {
  const { theme, todayIso, isSalaryMasked } = useApp();

  const isActiveToday = job.startDate <= todayIso && job.endDate >= todayIso;
  const isPastJob = job.endDate < todayIso;
  const daysUntilStart = diffInCalendarDays(todayIso, job.startDate);
  const daysSinceEnd = Math.abs(diffInCalendarDays(todayIso, job.endDate));
  const totalShifts = job.shifts.length * job.totalDays;

  const pulseAnim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!isActiveToday || variant !== 'upcoming') {
      pulseAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.3,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 750,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [isActiveToday, variant, pulseAnim]);

  let accentColor = theme.primaryContainer;
  let statusDotColor = theme.primaryContainer;
  let statusLineText = '';
  let statusLineColor = theme.primary;

  if (variant === 'paid' || job.status === 'PAID') {
    accentColor = theme.statusPaid;
    statusDotColor = theme.statusPaid;
    statusLineText = 'Đã thanh toán';
    statusLineColor = theme.statusPaid;
  } else if (variant === 'unpaid') {
    if (isPastJob) {
      accentColor = theme.statusUnpaid;
      statusDotColor = theme.statusUnpaid;
      statusLineText =
        daysSinceEnd === 0
          ? 'Hoàn thành hôm nay • Chờ nhận'
          : `Đã làm ${daysSinceEnd} ngày trước • Chờ nhận`;
      statusLineColor = theme.statusUnpaid;
    } else if (isActiveToday) {
      accentColor = theme.tertiary;
      statusDotColor = theme.tertiary;
      statusLineText = 'Đang làm hôm nay • Chưa nhận';
      statusLineColor = theme.tertiary;
    } else {
      accentColor = theme.primaryContainer;
      statusDotColor = theme.primaryContainer;
      statusLineText = `Sắp tới (còn ${Math.max(1, daysUntilStart)} ngày) • Chưa nhận`;
      statusLineColor = theme.primary;
    }
  } else if (isActiveToday) {
    accentColor = theme.tertiary;
    statusDotColor = theme.tertiary;
    statusLineText = 'Đang làm hôm nay';
    statusLineColor = theme.tertiary;
  } else if (daysUntilStart > 0) {
    accentColor = theme.secondaryContainer;
    statusDotColor = theme.secondary;
    statusLineText = `Sắp tới • Còn ${daysUntilStart} ngày`;
    statusLineColor = theme.secondary;
  } else {
    accentColor = theme.primaryContainer;
    statusDotColor = theme.primaryContainer;
    statusLineText = `${job.totalDays} ngày • ${job.shifts.length} ca/ngày`;
    statusLineColor = theme.primary;
  }

  return (
    <Pressable
      onPress={() => onPress(job)}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: theme.surfaceContainerLowest,
          shadowColor: theme.onSurface,
        },
        pressed && styles.pressed,
      ]}
    >
      {/* Left Vertical Accent Stripe */}
      <View style={[styles.accentStripe, { backgroundColor: accentColor }]} />

      {/* Left Column: Status + Title + Meta */}
      <View style={styles.leftCol}>
        <View style={styles.statusRow}>
          <Animated.View
            style={[
              styles.statusDot,
              {
                backgroundColor: statusDotColor,
                opacity: isActiveToday && variant === 'upcoming' ? pulseAnim : 1,
              },
            ]}
          />
          <Text
            numberOfLines={1}
            style={[styles.statusText, { color: statusLineColor }]}
          >
            {statusLineText}
          </Text>
        </View>

        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[styles.jobTitle, { color: theme.onSurface }]}
        >
          {job.jobName}
        </Text>

        <View style={styles.metaRow}>
          <Clock size={12} color={theme.onSurfaceVariant} />
          <Text
            numberOfLines={1}
            style={[styles.metaText, { color: theme.onSurfaceVariant }]}
          >
            {variant === 'unpaid'
              ? `${formatDateRangeShort(job.startDate, job.endDate)} • ${totalShifts} ca`
              : `${formatDateRangeShort(job.startDate, job.endDate)} • ${formatShiftsSummary(job.shifts)}`}
          </Text>
          {Boolean(job.imageUrl) && (
            <ImageIcon
              size={12}
              color={theme.outline}
              style={{ marginLeft: 2 }}
            />
          )}
        </View>

        {showNotePreview && Boolean(job.note?.trim()) && (
          <Text
            numberOfLines={1}
            style={[styles.notePreview, { color: theme.outline }]}
          >
            Ghi chú: {job.note}
          </Text>
        )}
      </View>

      {/* Right Column: Amount + Badge + Chevron */}
      <View style={styles.rightCol}>
        <View style={styles.amountBlock}>
          <Text
            numberOfLines={1}
            style={[
              styles.amountText,
              {
                color:
                  variant === 'unpaid' ? theme.primary : theme.onSurface,
              },
            ]}
          >
            {isSalaryMasked ? '•••••• đ' : formatVnd(job.grandTotal)}
          </Text>

          {job.status === 'PAID' ? (
            <View
              style={[
                styles.badge,
                { backgroundColor: theme.statusPaidBg },
              ]}
            >
              <CheckCircle2 size={10} color={theme.statusPaid} />
              <Text
                numberOfLines={1}
                style={[styles.badgeText, { color: theme.statusPaid }]}
              >
                Đã nhận
              </Text>
            </View>
          ) : (
            <View
              style={[
                styles.badge,
                {
                  backgroundColor:
                    variant === 'unpaid'
                      ? theme.statusUnpaidBg
                      : theme.surfaceContainerLow,
                },
              ]}
            >
              <Text
                style={[
                  styles.badgeText,
                  {
                    color:
                      variant === 'unpaid'
                        ? theme.statusUnpaid
                        : theme.tertiary,
                  },
                ]}
              >
                {variant === 'unpaid'
                  ? 'Chưa nhận'
                  : job.isPackageSalary
                    ? 'Trọn gói'
                    : `${job.totalDays} ngày`}
              </Text>
            </View>
          )}
        </View>
        <ChevronRight size={18} color={theme.outlineVariant} />
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    width: '100%',
    minHeight: 76,
    borderRadius: 18,
    paddingVertical: 12,
    paddingRight: 12,
    paddingLeft: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  pressed: {
    transform: [{ scale: 0.985 }],
    opacity: 0.94,
  },
  accentStripe: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 5,
  },
  leftCol: {
    flex: 1,
    minWidth: 0,
    paddingRight: 10,
    gap: 2,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '600',
  },
  jobTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 1,
  },
  metaText: {
    fontSize: 12,
    flex: 1,
  },
  notePreview: {
    fontSize: 11,
    fontStyle: 'italic',
    marginTop: 2,
  },
  rightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 6,
  },
  amountBlock: {
    alignItems: 'flex-end',
    gap: 4,
  },
  amountText: {
    fontSize: 14,
    fontWeight: '700',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
});
