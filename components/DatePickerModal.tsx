import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { useApp } from '../context/AppContext';
import { getTodayIso } from '../utils/format';

interface DatePickerModalProps {
  visible: boolean;
  title?: string;
  selectedIso: string;
  minDateIso?: string;
  onSelect: (iso: string) => void;
  onClose: () => void;
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

interface DayCell {
  iso: string;
  day: number;
  inMonth: boolean;
}

function parseIsoParts(iso: string): { y: number; m: number; d: number } {
  const parts = iso.split('-').map(Number);
  if (parts.length === 3 && !parts.some((n) => Number.isNaN(n))) {
    return { y: parts[0], m: parts[1] - 1, d: parts[2] };
  }
  const now = new Date();
  return { y: now.getFullYear(), m: now.getMonth(), d: now.getDate() };
}

function buildGrid(year: number, monthIndex: number): DayCell[] {
  const firstDay = new Date(year, monthIndex, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const prevMonthDays = new Date(year, monthIndex, 0).getDate();
  const cells: DayCell[] = [];

  for (let i = startOffset - 1; i >= 0; i--) {
    const d = prevMonthDays - i;
    const dt = new Date(year, monthIndex - 1, d);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ iso, day: d, inMonth: false });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ iso, day: d, inMonth: true });
  }
  const rem = (7 - (cells.length % 7)) % 7;
  for (let d = 1; d <= rem; d++) {
    const dt = new Date(year, monthIndex + 1, d);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ iso, day: d, inMonth: false });
  }
  return cells;
}

export function DatePickerModal({
  visible,
  title = 'Chọn ngày',
  selectedIso,
  minDateIso,
  onSelect,
  onClose,
}: DatePickerModalProps) {
  const { theme } = useApp();
  const todayIso = getTodayIso();
  const initial = parseIsoParts(selectedIso || todayIso);

  const [viewYear, setViewYear] = useState(initial.y);
  const [viewMonth, setViewMonth] = useState(initial.m);
  const minParts = minDateIso ? parseIsoParts(minDateIso) : null;
  const canGoPrevMonth =
    !minParts ||
    viewYear > minParts.y ||
    (viewYear === minParts.y && viewMonth > minParts.m);

  useEffect(() => {
    if (visible) {
      const p = parseIsoParts(selectedIso || todayIso);
      setViewYear(p.y);
      setViewMonth(p.m);
    }
  }, [visible, selectedIso, todayIso]);

  const rows = useMemo(() => {
    const grid = buildGrid(viewYear, viewMonth);
    const out: DayCell[][] = [];
    for (let i = 0; i < grid.length; i += 7) {
      out.push(grid.slice(i, i + 7));
    }
    return out;
  }, [viewYear, viewMonth]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.overlay,
          theme.isDark && { backgroundColor: 'rgba(2, 6, 15, 0.74)' },
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surfaceContainerLowest,
              borderColor: theme.isDark
                ? theme.glassBorder
                : theme.outlineVariant,
            },
          ]}
        >
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <View
                style={[
                  styles.iconBox,
                  { backgroundColor: theme.primaryFixed },
                ]}
              >
                <CalendarDays size={16} color={theme.primary} />
              </View>
              <Text style={[styles.title, { color: theme.onSurface }]}>
                {title}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={[
                styles.closeBtn,
                { backgroundColor: theme.surfaceContainer },
              ]}
            >
              <X size={15} color={theme.onSurfaceVariant} />
            </Pressable>
          </View>

          {/* Month Navigation */}
          <View style={styles.monthBar}>
            <Pressable
              disabled={!canGoPrevMonth}
              onPress={prevMonth}
              style={[
                styles.navBtn,
                {
                  backgroundColor: theme.surfaceContainerLow,
                  opacity: canGoPrevMonth ? 1 : 0.3,
                },
              ]}
            >
              <ChevronLeft size={18} color={theme.onSurface} />
            </Pressable>

            <Text style={[styles.monthLabel, { color: theme.onSurface }]}>
              Tháng {viewMonth + 1}, {viewYear}
            </Text>

            <Pressable
              onPress={nextMonth}
              style={[
                styles.navBtn,
                { backgroundColor: theme.surfaceContainerLow },
              ]}
            >
              <ChevronRight size={18} color={theme.onSurface} />
            </Pressable>
          </View>

          {/* Weekday Headers */}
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

          {/* Calendar Grid */}
          <View style={styles.grid}>
            {rows.map((week, rIdx) => (
              <View key={`r-${rIdx}`} style={styles.weekRow}>
                {week.map((cell) => {
                  const isDisabled = Boolean(
                    minDateIso && cell.iso < minDateIso
                  );
                  const isSelected = cell.iso === selectedIso;
                  const isToday = cell.iso === todayIso;
                  return (
                    <Pressable
                      key={cell.iso}
                      disabled={isDisabled}
                      onPress={() => {
                        if (isDisabled) return;
                        onSelect(cell.iso);
                        onClose();
                      }}
                      style={[
                        styles.cell,
                        isDisabled && { opacity: 0.28 },
                      ]}
                    >
                      <View
                        style={[
                          styles.dayPill,
                          isSelected &&
                            !isDisabled && {
                              backgroundColor: theme.primaryContainer,
                            },
                          !isSelected &&
                            isToday && {
                              borderWidth: 1.5,
                              borderColor: theme.primaryContainer,
                              backgroundColor: theme.primaryFixed,
                            },
                        ]}
                      >
                        <Text
                          style={[
                            styles.dayText,
                            {
                              color:
                                isSelected && !isDisabled
                                  ? theme.onPrimary
                                  : !cell.inMonth || isDisabled
                                    ? theme.outlineVariant
                                    : isToday
                                      ? theme.primary
                                      : theme.onSurface,
                              fontWeight:
                                isSelected || isToday ? '800' : '600',
                            },
                          ]}
                        >
                          {cell.day}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          {/* Footer Quick Pick */}
          <View style={styles.footer}>
            <Pressable
              onPress={() => {
                onSelect(todayIso);
                onClose();
              }}
              style={[
                styles.todayBtn,
                { backgroundColor: theme.primaryFixed },
              ]}
            >
              <Text style={[styles.todayBtnText, { color: theme.primary }]}>
                Chọn Hôm nay
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 18, 26, 0.56)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 24,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBox: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navBtn: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthLabel: {
    fontSize: 14.5,
    fontWeight: '800',
  },
  weekdayRow: {
    flexDirection: 'row',
  },
  weekdayText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
  },
  grid: {
    gap: 4,
  },
  weekRow: {
    flexDirection: 'row',
  },
  cell: {
    flex: 1,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayPill: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayText: {
    fontSize: 13,
  },
  footer: {
    alignItems: 'center',
    paddingTop: 2,
  },
  todayBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
  },
  todayBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
});
