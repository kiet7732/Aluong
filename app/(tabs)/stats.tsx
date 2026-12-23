import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Settings,
  TrendingUp,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { JobHorizontalCard } from '../../components/JobHorizontalCard';
import { EmptyState, SectionHeader } from '../../components/ui';
import { UpdateHeaderButton } from '../../components/UpdateHeaderButton';
import { useApp } from '../../context/AppContext';
import { formatVnd, formatVndCompact, getTodayIso } from '../../utils/formatters';

export default function StatsScreen() {
  const {
    theme,
    jobs,
    openJobDetail,
    openSettings,
    isSalaryMasked: isMasked,
    setSalaryMasked,
  } = useApp();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const today = new Date(`${getTodayIso()}T00:00:00`);

  const [selectedYear, setSelectedYear] = useState(today.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(
    today.getMonth() + 1
  ); // 1..12
  const [showAllMonths, setShowAllMonths] = useState(false);
  const chartScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  // Cash-basis: if an older unpaid job is paid in a newer month, attribute it to `paidAt` month
  const getPaidDate = (j: { paidAt?: string; startDate: string }) =>
    j.paidAt || j.startDate;

  const paidJobsInYear = useMemo(
    () =>
      jobs.filter(
        (j) =>
          j.status === 'PAID' && getPaidDate(j).startsWith(`${selectedYear}-`)
      ),
    [jobs, selectedYear]
  );

  // Build all 12 months (T1-T12) scrollable horizontally (6 visible at a time)
  const chartMonths = useMemo(() => {
    const months: { month: number; label: string; total: number }[] = [];
    for (let m = 1; m <= 12; m++) {
      const prefix = `${selectedYear}-${String(m).padStart(2, '0')}`;
      const total = paidJobsInYear
        .filter((j) => getPaidDate(j).startsWith(prefix))
        .reduce((sum, j) => sum + j.grandTotal, 0);
      months.push({ month: m, label: `T${m}`, total });
    }
    return months;
  }, [paidJobsInYear, selectedYear]);

  useEffect(() => {
    if (selectedMonth >= 7) {
      const timer = setTimeout(() => {
        chartScrollRef.current?.scrollToEnd({ animated: false });
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [selectedMonth]);

  const maxBarValue = useMemo(
    () => Math.max(...chartMonths.map((m) => m.total), 1),
    [chartMonths]
  );

  const averageMonthly = useMemo(() => {
    const active = chartMonths.filter((m) => m.total > 0);
    if (active.length === 0) return 0;
    const sum = active.reduce((acc, m) => acc + m.total, 0);
    return Math.round(sum / active.length);
  }, [chartMonths]);

  const selectedMonthPrefix = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;

  const selectedMonthJobs = useMemo(
    () =>
      paidJobsInYear.filter((j) =>
        getPaidDate(j).startsWith(selectedMonthPrefix)
      ),
    [paidJobsInYear, selectedMonthPrefix]
  );

  const selectedMonthTotal = useMemo(
    () => selectedMonthJobs.reduce((sum, j) => sum + j.grandTotal, 0),
    [selectedMonthJobs]
  );

  const selectedMonthShiftCount = useMemo(
    () =>
      selectedMonthJobs.reduce(
        (sum, j) => sum + j.shifts.length * j.totalDays,
        0
      ),
    [selectedMonthJobs]
  );

  const avgPerShift =
    selectedMonthShiftCount > 0
      ? Math.round(selectedMonthTotal / selectedMonthShiftCount)
      : 0;

  const displayedArchiveJobs = showAllMonths
    ? paidJobsInYear
    : selectedMonthJobs;

  return (
    <View style={[styles.container, { backgroundColor: 'transparent' }]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + 12,
            paddingBottom: Math.max(insets.bottom, 16) + 104,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Utility Bar: Year Selector & Settings */}
        <View style={styles.topBar}>
          <View style={styles.yearRow}>
            <View
              style={[
                styles.yearPill,
                {
                  backgroundColor: theme.surfaceContainerLowest,
                  borderColor: theme.outlineVariant,
                },
              ]}
            >
              <Pressable
                accessibilityLabel="Năm trước"
                hitSlop={6}
                onPress={() => setSelectedYear((y) => y - 1)}
                style={({ pressed }) => [
                  styles.yearArrow,
                  { backgroundColor: theme.surfaceContainerLow },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <ChevronLeft
                  size={20}
                  color={theme.onSurface}
                  strokeWidth={2.4}
                />
              </Pressable>
              <Text style={[styles.yearText, { color: theme.onSurface }]}>
                {selectedYear}
              </Text>
              <Pressable
                accessibilityLabel="Năm sau"
                hitSlop={6}
                onPress={() => setSelectedYear((y) => y + 1)}
                style={({ pressed }) => [
                  styles.yearArrow,
                  { backgroundColor: theme.surfaceContainerLow },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <ChevronRight
                  size={20}
                  color={theme.onSurface}
                  strokeWidth={2.4}
                />
              </Pressable>
            </View>

            <View
              style={[
                styles.yearBadge,
                { backgroundColor: theme.primaryFixed },
              ]}
            >
              <Text
                style={[styles.yearBadgeText, { color: theme.onPrimaryFixed }]}
              >
                {selectedYear === today.getFullYear()
                  ? 'NĂM NAY'
                  : `NĂM ${selectedYear}`}
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <UpdateHeaderButton size={40} />
            <Pressable
              onPress={openSettings}
              style={[
                styles.settingsBtn,
                { backgroundColor: theme.surfaceContainerLowest },
              ]}
            >
              <Settings size={19} color={theme.onSurfaceVariant} />
            </Pressable>
          </View>
        </View>

        {/* Hero Paid Summary Card */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: theme.surfaceContainerLowest,
              shadowColor: theme.onSurface,
            },
          ]}
        >
          <View style={styles.heroHeader}>
            <View style={styles.heroLabelRow}>
              <View
                style={[
                  styles.pulseDot,
                  { backgroundColor: theme.primaryContainer },
                ]}
              />
              <Text
                style={[styles.heroLabel, { color: theme.onSurfaceVariant }]}
              >
                ĐÃ NHẬN TRONG THÁNG {selectedMonth}
              </Text>
            </View>
            <Pressable
              onPress={() => setSalaryMasked(!isMasked)}
              style={styles.eyeBtn}
            >
              {isMasked ? (
                <EyeOff size={18} color={theme.onSurfaceVariant} />
              ) : (
                <Eye size={18} color={theme.onSurfaceVariant} />
              )}
            </Pressable>
          </View>

          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            style={[styles.heroBalance, { color: theme.primaryContainer }]}
          >
            {isMasked ? '•••••••• đ' : formatVnd(selectedMonthTotal)}
          </Text>

          <View style={styles.completedRow}>
            <CheckCircle2 size={15} color={theme.statusPaid} />
            <Text
              style={[
                styles.completedText,
                { color: theme.onSurfaceVariant },
              ]}
            >
              Hoàn thành:{' '}
              <Text style={{ fontWeight: '700', color: theme.onSurface }}>
                {selectedMonthShiftCount} ca
              </Text>{' '}
              •{' '}
              <Text style={{ fontWeight: '700', color: theme.onSurface }}>
                {selectedMonthJobs.length} công việc
              </Text>
            </Text>
          </View>

          {/* Quick Metrics Strip */}
          <View
            style={[
              styles.metricsStrip,
              { borderTopColor: theme.surfaceContainerHigh },
            ]}
          >
            <View style={styles.metricCol}>
              <Text
                style={[styles.metricLabel, { color: theme.onSurfaceVariant }]}
              >
                Trung bình / ca
              </Text>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={[styles.metricValue, { color: theme.onSurface }]}
              >
                {isMasked ? '•••••• đ' : formatVnd(avgPerShift)}
              </Text>
            </View>
            <View
              style={[
                styles.metricDivider,
                { backgroundColor: theme.surfaceContainerHigh },
              ]}
            />
            <View style={styles.metricCol}>
              <Text
                numberOfLines={1}
                style={[styles.metricLabel, { color: theme.onSurfaceVariant }]}
              >
                TB / tháng
              </Text>
              <View style={styles.trendRow}>
                <TrendingUp size={13} color={theme.statusPaid} />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[styles.metricValue, { color: theme.statusPaid }]}
                >
                  {isMasked ? '••••••' : formatVndCompact(averageMonthly)}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Interactive 12-Month Scrollable Bar Chart Card */}
        <View
          style={[
            styles.chartCard,
            {
              backgroundColor: theme.surfaceContainerLowest,
              shadowColor: theme.onSurface,
            },
          ]}
        >
          <View style={styles.chartHeader}>
            <View>
              <Text style={[styles.chartTitle, { color: theme.onSurface }]}>
                Biểu đồ thu nhập theo tháng (T1 – T12)
              </Text>
              <Text
                style={[styles.chartSub, { color: theme.onSurfaceVariant }]}
              >
                Vuốt ngang xem cả năm • Chạm cột tháng để lọc
              </Text>
            </View>
          </View>

          <View style={styles.chartCanvasWrap}>
            {/* Subtle horizontal dashed guide lines (matching Stitch chart design) */}
            <View pointerEvents="none" style={styles.guideLinesWrap}>
              <View
                style={[
                  styles.guideLine,
                  { borderBottomColor: theme.outlineVariant },
                ]}
              />
              <View
                style={[
                  styles.guideLine,
                  { borderBottomColor: theme.outlineVariant },
                ]}
              />
              <View
                style={[
                  styles.guideLine,
                  { borderBottomColor: theme.outlineVariant },
                ]}
              />
            </View>

            <ScrollView
              ref={chartScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.barsArea}
            >
            {chartMonths.map((item) => {
              const isSelected = !showAllMonths && item.month === selectedMonth;
              const ratio = item.total > 0 ? item.total / maxBarValue : 0.06;
              const barHeight = Math.max(12, Math.round(ratio * 130));

              return (
                <Pressable
                  key={item.month}
                  onPress={() => {
                    setSelectedMonth(item.month);
                    setShowAllMonths(false);
                  }}
                  style={styles.barColumn}
                >
                  {isSelected && (
                    <View
                      style={[
                        styles.valuePill,
                        { backgroundColor: theme.primaryContainer },
                      ]}
                    >
                      <Text
                        style={[
                          styles.valuePillText,
                          { color: theme.onPrimary },
                        ]}
                      >
                        {isMasked ? '•••' : formatVndCompact(item.total)}
                      </Text>
                    </View>
                  )}

                  <View style={styles.barTrack}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          height: barHeight,
                          backgroundColor: isSelected
                            ? theme.primaryContainer
                            : theme.surfaceContainerHigh,
                        },
                      ]}
                    />
                  </View>

                  <Text
                    numberOfLines={1}
                    style={[
                      styles.barLabel,
                      {
                        color: isSelected
                          ? theme.primary
                          : theme.onSurfaceVariant,
                        fontWeight: isSelected ? '800' : '600',
                      },
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
            </ScrollView>
          </View>

          <View
            style={[
              styles.chartFooter,
              { borderTopColor: theme.surfaceContainer },
            ]}
          >
            <View style={styles.chartFooterLeft}>
              <View
                style={[
                  styles.legendDot,
                  { backgroundColor: theme.primaryContainer },
                ]}
              />
              <Text
                style={[
                  styles.chartFooterText,
                  { color: theme.onSurfaceVariant },
                ]}
              >
                {showAllMonths
                  ? `Tất cả năm ${selectedYear}`
                  : `Đang lọc Tháng ${selectedMonth}`}
              </Text>
            </View>
            <Text
              style={[
                styles.chartFooterAvg,
                { color: theme.onSurfaceVariant },
              ]}
            >
              TB: {isMasked ? '••••••' : formatVndCompact(averageMonthly)}/tháng
            </Text>
          </View>
        </View>

        {/* Paid Jobs Archive Section (Selected Month — max 4 items) */}
        <View style={styles.archiveSection}>
          <SectionHeader
            title={
              showAllMonths
                ? `Đã nhận • Năm ${selectedYear}`
                : `Đã nhận • Tháng ${selectedMonth}/${selectedYear}`
            }
            count={displayedArchiveJobs.length}
            countBackgroundColor={theme.statusPaidBg}
            countTextColor={theme.statusPaid}
            actionLabel="Tất cả"
            onActionPress={() =>
              router.push(
                showAllMonths
                  ? `/jobs-list?section=paid&year=${selectedYear}`
                  : `/jobs-list?section=paid&month=${selectedMonthPrefix}`
              )
            }
          />

          <View style={styles.cardStack}>
            {displayedArchiveJobs.length === 0 ? (
              <EmptyState
                message={`Chưa có khoản lương đã nhận trong ${showAllMonths ? `năm ${selectedYear}` : `Tháng ${selectedMonth}`}.`}
              />
            ) : (
              displayedArchiveJobs.slice(0, 4).map((job) => (
                <JobHorizontalCard
                  key={job.id}
                  job={job}
                  variant="paid"
                  onPress={openJobDetail}
                />
              ))
            )}
          </View>

          {/* Dedicated button to view ALL paid history for the currently selected year */}
          <Pressable
            onPress={() =>
              router.push(`/jobs-list?section=paid&year=${selectedYear}`)
            }
            style={({ pressed }) => [
              styles.allHistoryBtn,
              {
                backgroundColor: theme.surfaceContainerLowest,
                borderColor: theme.outlineVariant,
              },
              pressed && { opacity: 0.85 },
            ]}
          >
            <View style={styles.allHistoryLeft}>
              <View
                style={[
                  styles.allHistoryIconBox,
                  { backgroundColor: theme.statusPaidBg },
                ]}
              >
                <CheckCircle2 size={15} color={theme.statusPaid} />
              </View>
              <Text
                numberOfLines={1}
                style={[styles.allHistoryText, { color: theme.onSurface }]}
              >
                Xem tất cả lịch sử đã nhận năm {selectedYear}
              </Text>
            </View>
            <ChevronRight size={16} color={theme.onSurfaceVariant} />
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    paddingHorizontal: 16,
    gap: 14,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  yearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  yearPill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    paddingHorizontal: 5,
    borderRadius: 999,
    borderWidth: 1,
    gap: 8,
  },
  yearArrow: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  yearText: {
    fontSize: 17,
    fontWeight: '800',
    minWidth: 50,
    textAlign: 'center',
  },
  yearBadge: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  yearBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  settingsBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    borderRadius: 22,
    padding: 18,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 16,
    elevation: 3,
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  heroLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  eyeBtn: {
    padding: 4,
  },
  heroBalance: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.6,
    marginTop: 8,
  },
  completedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  completedText: {
    fontSize: 12.5,
  },
  metricsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  metricCol: {
    flex: 1,
  },
  metricDivider: {
    width: 1,
    height: 24,
    marginHorizontal: 8,
  },
  metricLabel: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  metricValue: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
  trendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 2,
  },
  chartCard: {
    borderRadius: 22,
    padding: 18,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 14,
    elevation: 2,
  },
  chartHeader: {
    marginBottom: 14,
  },
  chartTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  chartSub: {
    fontSize: 12,
    marginTop: 2,
  },
  chartCanvasWrap: {
    position: 'relative',
  },
  guideLinesWrap: {
    position: 'absolute',
    top: 28,
    left: 0,
    right: 0,
    bottom: 24,
    justifyContent: 'space-between',
    opacity: 0.35,
  },
  guideLine: {
    width: '100%',
    borderBottomWidth: 1,
    borderStyle: 'dashed',
  },
  barsArea: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 180,
    paddingTop: 28,
    paddingHorizontal: 4,
    gap: 10,
  },
  barColumn: {
    width: 48,
    alignItems: 'center',
    justifyContent: 'flex-end',
    height: '100%',
  },
  valuePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    marginBottom: 4,
  },
  valuePillText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  barTrack: {
    width: '100%',
    maxWidth: 34,
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  barFill: {
    width: '100%',
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
  },
  barLabel: {
    fontSize: 11.5,
    marginTop: 6,
  },
  chartFooter: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chartFooterLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  chartFooterText: {
    fontSize: 11.5,
  },
  chartFooterAvg: {
    fontSize: 11,
    fontWeight: '700',
  },
  archiveSection: {
    gap: 10,
  },
  archiveHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  archiveTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  archiveTitle: {
    fontSize: 16.5,
    fontWeight: '700',
  },
  monthTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  monthTagText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  filterToggle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  cardStack: {
    gap: 10,
  },
  allHistoryBtn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  allHistoryLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  allHistoryIconBox: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allHistoryText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
  },
  emptyBox: {
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 12.5,
    textAlign: 'center',
  },
});
