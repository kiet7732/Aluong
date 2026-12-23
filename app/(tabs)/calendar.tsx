import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Hourglass,
  PlusCircle,
  Settings,
  Wallet,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { JobHorizontalCard } from '../../components/JobHorizontalCard';
import { EmptyState } from '../../components/ui';
import { UpdateHeaderButton } from '../../components/UpdateHeaderButton';
import { useApp } from '../../context/AppContext';
import {
  formatShortDate,
  formatVnd,
  formatVndCompact,
  getVietnameseWeekday,
  isDateInRange,
} from '../../utils/formatters';

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

interface CalendarCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
  isSunday: boolean;
}

function buildMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstDay = new Date(year, monthIndex, 1);
  // Convert JS Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const prevMonthDays = new Date(year, monthIndex, 0).getDate();

  const cells: CalendarCell[] = [];

  for (let i = startOffset - 1; i >= 0; i--) {
    const d = prevMonthDays - i;
    const dateObj = new Date(year, monthIndex - 1, d);
    const iso = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({
      iso,
      day: d,
      inCurrentMonth: false,
      isSunday: dateObj.getDay() === 0,
    });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dateObj = new Date(year, monthIndex, d);
    const iso = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({
      iso,
      day: d,
      inCurrentMonth: true,
      isSunday: dateObj.getDay() === 0,
    });
  }

  const remaining = (7 - (cells.length % 7)) % 7;
  for (let d = 1; d <= remaining; d++) {
    const dateObj = new Date(year, monthIndex + 1, d);
    const iso = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({
      iso,
      day: d,
      inCurrentMonth: false,
      isSunday: dateObj.getDay() === 0,
    });
  }

  return cells;
}

export default function CalendarScreen() {
  const {
    theme,
    jobs,
    openJobDetail,
    openAiSheet,
    openSettings,
    todayIso,
    isSalaryMasked,
  } = useApp();
  const insets = useSafeAreaInsets();

  const initialDate = new Date(`${todayIso}T00:00:00`);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [selectedIso, setSelectedIso] = useState(todayIso);

  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const monthStartIso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-01`;
  const lastDayOfMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const monthEndIso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(lastDayOfMonth).padStart(2, '0')}`;

  const monthJobs = useMemo(
    () =>
      jobs.filter(
        (j) => j.startDate <= monthEndIso && j.endDate >= monthStartIso
      ),
    [jobs, monthStartIso, monthEndIso]
  );

  const monthStats = useMemo(() => {
    let shiftCount = 0;
    let totalExpected = 0;
    let totalPending = 0;

    for (const job of monthJobs) {
      shiftCount += job.shifts.length * job.totalDays;
      totalExpected += job.grandTotal;
      if (job.status === 'UNPAID') {
        totalPending += job.grandTotal;
      }
    }
    return { shiftCount, totalExpected, totalPending };
  }, [monthJobs]);

  const selectedDayJobs = useMemo(
    () =>
      jobs.filter((j) => isDateInRange(selectedIso, j.startDate, j.endDate)),
    [jobs, selectedIso]
  );

  const selectedDayTotal = useMemo(
    () => selectedDayJobs.reduce((sum, j) => sum + j.dailyTotal, 0),
    [selectedDayJobs]
  );

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const d = new Date(`${todayIso}T00:00:00`);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setSelectedIso(todayIso);
  };

  // Pre-compute O(1) lookup maps for visible calendar cells inside useMemo
  // (avoids 42 x N inner array loops on every render)
  const { jobsByDateMap, rangeJobByDateMap } = useMemo(() => {
    const byDate = new Map<string, typeof jobs>();
    const rangeByDate = new Map<string, (typeof jobs)[number]>();

    for (const cell of cells) {
      const matching = jobs.filter((j) =>
        isDateInRange(cell.iso, j.startDate, j.endDate)
      );
      if (matching.length > 0) {
        byDate.set(cell.iso, matching);
        const multi = matching.find((j) => j.totalDays > 1);
        if (multi) {
          rangeByDate.set(cell.iso, multi);
        }
      }
    }
    return { jobsByDateMap: byDate, rangeJobByDateMap: rangeByDate };
  }, [cells, jobs]);

  // Group flat cells into 7-day week rows so flex:1 cells align seamlessly without sub-pixel wrapping
  const weekRows = useMemo(() => {
    const rows: CalendarCell[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      rows.push(cells.slice(i, i + 7));
    }
    return rows;
  }, [cells]);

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
        {/* Top Month Navigation Bar */}
        <View style={styles.topBar}>
          <View style={styles.monthNavLeft}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              style={[styles.monthTitle, { color: theme.onSurface }]}
            >
              Tháng {viewMonth + 1}, {viewYear}
            </Text>
            <View style={styles.arrowGroup}>
              <Pressable
                onPress={goPrevMonth}
                style={[
                  styles.arrowBtn,
                  { backgroundColor: theme.surfaceContainerLow },
                ]}
              >
                <ChevronLeft size={18} color={theme.onSurfaceVariant} />
              </Pressable>
              <Pressable
                onPress={goNextMonth}
                style={[
                  styles.arrowBtn,
                  { backgroundColor: theme.surfaceContainerLow },
                ]}
              >
                <ChevronRight size={18} color={theme.onSurfaceVariant} />
              </Pressable>
            </View>
          </View>

          <View style={styles.monthNavRight}>
            <Pressable
              onPress={goToday}
              style={[
                styles.todayPill,
                { backgroundColor: theme.surfaceContainerLow },
              ]}
            >
              <Text style={[styles.todayPillText, { color: theme.primary }]}>
                Hôm nay
              </Text>
            </Pressable>
            <UpdateHeaderButton size={34} />
            <Pressable
              onPress={openSettings}
              style={[
                styles.settingsMiniBtn,
                { backgroundColor: theme.surfaceContainerLowest },
              ]}
            >
              <Settings size={17} color={theme.onSurfaceVariant} />
            </Pressable>
          </View>
        </View>

        {/* Clean Borderless Monthly Calendar Card */}
        <View
          style={[
            styles.calendarCard,
            {
              backgroundColor: theme.surfaceContainerLowest,
              shadowColor: theme.onSurface,
            },
          ]}
        >
          {/* Days of Week Header */}
          <View style={styles.weekdayRow}>
            {WEEKDAYS.map((wd, idx) => (
              <Text
                key={wd}
                style={[
                  styles.weekdayText,
                  { color: idx === 6 ? theme.tertiary : theme.outline },
                ]}
              >
                {wd}
              </Text>
            ))}
          </View>

          {/* Calendar Grid (7 equal flex:1 columns per week row) */}
          <View style={styles.grid}>
            {weekRows.map((week, rowIdx) => (
              <View key={`week-${rowIdx}`} style={styles.weekRow}>
                {week.map((cell, colIndex) => {
                  const isSelected = cell.iso === selectedIso;
                  const isToday = cell.iso === todayIso;
                  const dayJobs = jobsByDateMap.get(cell.iso) ?? [];
                  const rangeJob = rangeJobByDateMap.get(cell.iso);

                  const isRangeStart =
                    rangeJob &&
                    (cell.iso === rangeJob.startDate || colIndex === 0);
                  const isRangeEnd =
                    rangeJob &&
                    (cell.iso === rangeJob.endDate || colIndex === 6);

                  const totalShiftsOnDay = dayJobs.reduce(
                    (sum, j) => sum + j.shifts.length,
                    0
                  );
                  const shiftDotCount = Math.min(3, totalShiftsOnDay);
                  const hasJobs = dayJobs.length > 0;
                  const hasAwaitingPayment = dayJobs.some(
                    (j) => j.status === 'UNPAID' && j.endDate < todayIso
                  );
                  const hasUpcomingJob = dayJobs.some(
                    (j) => j.status === 'UNPAID' && j.endDate >= todayIso
                  );
                  const allPaidJobs =
                    hasJobs && !hasAwaitingPayment && !hasUpcomingJob;

                  // 3 universally distinct semantic colors across all 4 themes (Light & Midnight Dark)
                  const upcomingFg = theme.isDark ? '#60A5FA' : '#2563EB';
                  const upcomingBg = theme.isDark
                    ? 'rgba(96, 165, 250, 0.20)'
                    : '#DBEAFE';
                  const awaitingFg = theme.statusUnpaid;
                  const awaitingBg = theme.statusUnpaidBg;
                  const paidFg = theme.statusPaid;
                  const paidBg = theme.statusPaidBg;

                  // Priority: Chưa trả lương (đã làm xong) > Chưa làm (sắp tới) > Đã trả lương
                  const dayState: 'awaiting' | 'upcoming' | 'paid' | 'none' =
                    hasAwaitingPayment
                      ? 'awaiting'
                      : hasUpcomingJob
                        ? 'upcoming'
                        : allPaidJobs
                          ? 'paid'
                          : 'none';

                  const stateFg =
                    dayState === 'awaiting'
                      ? awaitingFg
                      : dayState === 'upcoming'
                        ? upcomingFg
                        : dayState === 'paid'
                          ? paidFg
                          : theme.primary;
                  const stateBg =
                    dayState === 'awaiting'
                      ? awaitingBg
                      : dayState === 'upcoming'
                        ? upcomingBg
                        : dayState === 'paid'
                          ? paidBg
                          : theme.primaryFixed;

                  const rangeState: 'awaiting' | 'upcoming' | 'paid' = rangeJob
                    ? rangeJob.status === 'PAID'
                      ? 'paid'
                      : rangeJob.endDate < todayIso
                        ? 'awaiting'
                        : 'upcoming'
                    : 'upcoming';
                  const rangeBg =
                    rangeState === 'awaiting'
                      ? awaitingBg
                      : rangeState === 'paid'
                        ? paidBg
                        : upcomingBg;

                  const selectedBg =
                    dayState === 'awaiting'
                      ? awaitingFg
                      : dayState === 'upcoming'
                        ? theme.isDark
                          ? '#2563EB'
                          : upcomingFg
                        : dayState === 'paid'
                          ? theme.isDark
                            ? '#059669'
                            : paidFg
                          : theme.primaryContainer;
                  const selectedFg =
                    dayState === 'awaiting' && theme.isDark
                      ? '#111827'
                      : theme.onPrimary;

                  return (
                    <Pressable
                      key={cell.iso}
                      onPress={() => setSelectedIso(cell.iso)}
                      style={[
                        styles.cell,
                        !cell.inCurrentMonth && !isSelected && { opacity: 0.45 },
                      ]}
                    >
                      {/* Continuous Multi-Day Range Bar */}
                      {rangeJob && (
                        <View
                          style={[
                            styles.rangeBar,
                            {
                              backgroundColor: rangeBg,
                              borderTopLeftRadius: isRangeStart ? 14 : 0,
                              borderBottomLeftRadius: isRangeStart ? 14 : 0,
                              borderTopRightRadius: isRangeEnd ? 14 : 0,
                              borderBottomRightRadius: isRangeEnd ? 14 : 0,
                              left: isRangeStart ? 4 : 0,
                              right: isRangeEnd ? 4 : 0,
                            },
                          ]}
                        />
                      )}

                      {/* Unified Day Tile (wraps both number + shift dots cleanly) */}
                      <View
                        style={[
                          styles.dayTile,
                          isSelected && {
                            backgroundColor: selectedBg,
                            overflow: 'hidden',
                          },
                          !isSelected &&
                            dayState !== 'none' &&
                            !rangeJob && {
                              backgroundColor: stateBg,
                            },
                          !isSelected &&
                            isToday && {
                              borderWidth: 1.5,
                              borderColor:
                                dayState !== 'none'
                                  ? stateFg
                                  : theme.primaryContainer,
                              backgroundColor:
                                dayState !== 'none'
                                  ? stateBg
                                  : theme.primaryFixed,
                            },
                        ]}
                      >
                        <Text
                          style={[
                            styles.dayNumber,
                            {
                              color: isSelected
                                ? selectedFg
                                : !cell.inCurrentMonth
                                  ? theme.outlineVariant
                                  : dayState !== 'none'
                                    ? stateFg
                                    : isToday
                                      ? theme.primary
                                      : cell.isSunday
                                        ? theme.tertiary
                                        : theme.onSurface,
                              fontWeight:
                                isSelected ||
                                dayState !== 'none' ||
                                rangeJob ||
                                isToday
                                  ? '800'
                                  : '600',
                            },
                          ]}
                        >
                          {cell.day}
                        </Text>

                        {/* Shift Dots cleanly nested inside the day tile */}
                        <View style={styles.dotsRow}>
                          {Array.from({ length: shiftDotCount }).map(
                            (_, dotIdx) => (
                              <View
                                key={dotIdx}
                                style={[
                                  styles.dot,
                                  {
                                    backgroundColor: isSelected
                                      ? selectedFg
                                      : stateFg,
                                  },
                                ]}
                              />
                            )
                          )}
                        </View>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          {/* Visual Legend (3 clear states) */}
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View
                style={[
                  styles.legendDot,
                  {
                    backgroundColor: theme.isDark ? '#60A5FA' : '#2563EB',
                  },
                ]}
              />
              <Text style={[styles.legendText, { color: theme.outline }]}>
                Chưa làm
              </Text>
            </View>
            <View style={styles.legendItem}>
              <View
                style={[
                  styles.legendDot,
                  { backgroundColor: theme.statusUnpaid },
                ]}
              />
              <Text style={[styles.legendText, { color: theme.outline }]}>
                Chưa trả lương
              </Text>
            </View>
            <View style={styles.legendItem}>
              <View
                style={[
                  styles.legendDot,
                  { backgroundColor: theme.statusPaid },
                ]}
              />
              <Text style={[styles.legendText, { color: theme.outline }]}>
                Đã trả lương
              </Text>
            </View>
          </View>
        </View>

        {/* Monthly Summary Quick Stat Strip */}
        <View style={styles.statsStrip}>
          <View
            style={[
              styles.statCard,
              { backgroundColor: theme.surfaceContainerLowest },
            ]}
          >
            <View style={styles.statTop}>
              <CalendarCheck size={14} color={theme.primary} />
              <Text
                numberOfLines={1}
                style={[styles.statLabel, { color: theme.outline }]}
              >
                Số ca làm
              </Text>
            </View>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={[styles.statValue, { color: theme.onSurface }]}
            >
              {monthStats.shiftCount}{' '}
              <Text
                style={[styles.statUnit, { color: theme.onSurfaceVariant }]}
              >
                ca
              </Text>
            </Text>
          </View>

          <View
            style={[
              styles.statCard,
              { backgroundColor: theme.surfaceContainerLowest },
            ]}
          >
            <View style={styles.statTop}>
              <Wallet size={14} color={theme.primaryContainer} />
              <Text
                numberOfLines={1}
                style={[styles.statLabel, { color: theme.outline }]}
              >
                Tổng dự kiến
              </Text>
            </View>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={[styles.statValue, { color: theme.primary }]}
            >
              {isSalaryMasked ? '••••••' : formatVndCompact(monthStats.totalExpected)}
            </Text>
          </View>

          <View
            style={[
              styles.statCard,
              { backgroundColor: theme.surfaceContainerLowest },
            ]}
          >
            <View style={styles.statTop}>
              <Hourglass size={14} color={theme.tertiaryContainer} />
              <Text
                numberOfLines={1}
                style={[styles.statLabel, { color: theme.outline }]}
              >
                Đang chờ
              </Text>
            </View>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={[styles.statValue, { color: theme.tertiary }]}
            >
              {isSalaryMasked ? '••••••' : formatVndCompact(monthStats.totalPending)}
            </Text>
          </View>
        </View>

        {/* Daily Job List Section */}
        <View style={styles.dailySection}>
          <View
            style={[
              styles.dailySummaryCard,
              {
                backgroundColor: theme.surfaceContainerLowest,
                borderColor: theme.outlineVariant,
              },
            ]}
          >
            <View style={styles.dailyHeader}>
              <View style={styles.dailyTitleRow}>
                <View
                  style={[
                    styles.dailyBar,
                    { backgroundColor: theme.primaryContainer },
                  ]}
                />
                <View style={{ flex: 1 }}>
                  <Text
                    numberOfLines={1}
                    ellipsizeMode="tail"
                    style={[styles.dailyTitle, { color: theme.onSurface }]}
                  >
                    {getVietnameseWeekday(selectedIso)}, {formatShortDate(selectedIso)}
                  </Text>
                  <Text
                    style={[
                      styles.dailySubText,
                      { color: theme.onSurfaceVariant },
                    ]}
                  >
                    {selectedDayJobs.length > 0
                      ? `${selectedDayJobs.length} công việc • ${selectedDayJobs.reduce((s, j) => s + j.shifts.length, 0)} ca làm`
                      : 'Chưa có lịch làm việc'}
                  </Text>
                </View>
              </View>

              {selectedDayTotal > 0 && (
                <View
                  style={[
                    styles.dailyRatePill,
                    { backgroundColor: theme.primaryFixed },
                  ]}
                >
                  <Text
                    style={[styles.dailyRateText, { color: theme.primary }]}
                  >
                    {isSalaryMasked ? '•••••• đ' : formatVnd(selectedDayTotal)}
                  </Text>
                </View>
              )}
            </View>
          </View>

          <View style={styles.cardStack}>
            {selectedDayJobs.length === 0 ? (
              <EmptyState
                message={`Không có ca làm việc nào trong ngày ${formatShortDate(selectedIso)}.`}
                actionLabel="Thêm lịch ngày này"
                onActionPress={() =>
                  openAiSheet({ mode: 'manual', initialDate: selectedIso })
                }
              />
            ) : (
              selectedDayJobs.map((job) => (
                <JobHorizontalCard
                  key={job.id}
                  job={job}
                  variant={job.status === 'PAID' ? 'paid' : 'upcoming'}
                  showNotePreview
                  onPress={openJobDetail}
                />
              ))
            )}
          </View>
        </View>

        {/* Quick Add Shift Trigger (only when the day already has jobs; empty days use EmptyState CTA) */}
        {selectedDayJobs.length > 0 && (
          <Pressable
            onPress={() =>
              openAiSheet({ mode: 'manual', initialDate: selectedIso })
            }
            style={[
              styles.quickAddCard,
              { backgroundColor: theme.surfaceContainerLowest },
            ]}
          >
            <View style={styles.quickAddLeft}>
              <View
                style={[
                  styles.quickAddIcon,
                  { backgroundColor: theme.primaryFixed },
                ]}
              >
                <PlusCircle size={17} color={theme.primary} />
              </View>
              <Text style={[styles.quickAddText, { color: theme.onSurface }]}>
                Bạn có thêm ca làm phát sinh?
              </Text>
            </View>
            <View
              style={[
                styles.quickAddBtn,
                { backgroundColor: theme.primaryContainer },
              ]}
            >
              <Text style={[styles.quickAddBtnText, { color: theme.onPrimary }]}>
                Thêm ca
              </Text>
            </View>
          </Pressable>
        )}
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
    gap: 8,
  },
  monthNavLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  monthTitle: {
    flexShrink: 1,
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  arrowGroup: {
    flexDirection: 'row',
    gap: 4,
    flexShrink: 0,
  },
  arrowBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthNavRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  todayPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  todayPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  settingsMiniBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarCard: {
    borderRadius: 22,
    padding: 14,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 16,
    elevation: 3,
  },
  weekdayRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  weekdayText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  grid: {
    width: '100%',
  },
  weekRow: {
    flexDirection: 'row',
    width: '100%',
  },
  cell: {
    flex: 1,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  rangeBar: {
    position: 'absolute',
    top: 5,
    bottom: 5,
  },
  dayTile: {
    width: 40,
    height: 43,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  dayNumber: {
    fontSize: 13.5,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 3,
    height: 5,
    alignItems: 'center',
  },
  dot: {
    width: 4.5,
    height: 4.5,
    borderRadius: 2.5,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: 14,
    rowGap: 6,
    paddingTop: 10,
    marginTop: 4,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  legendPill: {
    width: 14,
    height: 7,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '600',
  },
  statsStrip: {
    flexDirection: 'row',
    gap: 8,
  },
  statCard: {
    flex: 1,
    borderRadius: 14,
    padding: 11,
    gap: 4,
  },
  statTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    flex: 1,
  },
  statValue: {
    fontSize: 16,
    fontWeight: '800',
  },
  statUnit: {
    fontSize: 12,
    fontWeight: '500',
  },
  dailySection: {
    gap: 10,
  },
  dailySummaryCard: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  dailyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  dailyTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dailyBar: {
    width: 4,
    height: 30,
    borderRadius: 2,
  },
  dailyTitle: {
    fontSize: 14.5,
    fontWeight: '800',
  },
  dailySubText: {
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 2,
  },
  dailyRatePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  dailyRateText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  cardStack: {
    gap: 10,
  },
  emptyBox: {
    borderRadius: 16,
    padding: 18,
    alignItems: 'center',
    gap: 10,
  },
  emptyText: {
    fontSize: 12.5,
    textAlign: 'center',
  },
  emptyAddBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  emptyAddBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  quickAddCard: {
    borderRadius: 16,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  quickAddLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  quickAddIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickAddText: {
    fontSize: 12.5,
    fontWeight: '600',
    flex: 1,
  },
  quickAddBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  quickAddBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
});
