import React, { useMemo, useState } from 'react';
import {
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  Search,
  X,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HopeAmbientBackground } from '../components/HopeAmbientBackground';
import { JobHorizontalCard } from '../components/JobHorizontalCard';
import { EmptyState } from '../components/ui';
import { useApp } from '../context/AppContext';
import { useNotification } from '../context/NotificationContext';
import { Job } from '../types/job';
import { formatVnd } from '../utils/formatters';

type SectionType = 'upcoming' | 'unpaid' | 'paid';

interface MonthSection {
  monthKey: string; // YYYY-MM
  title: string; // "Tháng 11, 2026"
  subtotal: number;
  data: Job[];
}

function formatMonthTitle(monthKey: string): string {
  const [y, m] = monthKey.split('-');
  const monthNum = Number(m);
  if (!y || !monthNum) return monthKey;
  return `Tháng ${monthNum}, ${y}`;
}

export default function JobsListScreen() {
  const { section, month, year } = useLocalSearchParams<{
    section?: string;
    month?: string;
    year?: string;
  }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    theme,
    jobs,
    upcomingAndActiveJobs,
    awaitingPaymentJobs,
    markAllUnpaidAsPaid,
    openJobDetail,
    isSalaryMasked,
  } = useApp();
  const { showConfirm, showNotification } = useNotification();
  const [query, setQuery] = useState('');

  const activeSection: SectionType =
    section === 'unpaid' || section === 'paid' ? section : 'upcoming';
  const monthFilter =
    typeof month === 'string' && /^\d{4}-\d{2}$/.test(month) ? month : null;
  const yearFilter =
    !monthFilter && typeof year === 'string' && /^\d{4}$/.test(year)
      ? year
      : null;

  const meta = useMemo(() => {
    if (activeSection === 'unpaid') {
      return {
        title: 'Đang chờ nhận lương',
        subtitle: 'Các công việc chưa thanh toán',
        variant: 'unpaid' as const,
        Icon: Clock,
        accent: theme.statusUnpaid,
        accentBg: theme.statusUnpaidBg,
      };
    }
    if (activeSection === 'paid') {
      const paidTitle = monthFilter
        ? `Đã nhận • ${formatMonthTitle(monthFilter)}`
        : yearFilter
          ? `Đã nhận • Năm ${yearFilter}`
          : 'Lịch sử đã nhận lương';
      return {
        title: paidTitle,
        subtitle: 'Toàn bộ khoản lương đã hoàn tất thanh toán',
        variant: 'paid' as const,
        Icon: CheckCircle2,
        accent: theme.statusPaid,
        accentBg: theme.statusPaidBg,
      };
    }
    return {
      title: 'Lịch sắp tới & Đang làm',
      subtitle: 'Tất cả ca làm hiện tại và sắp diễn ra',
      variant: 'upcoming' as const,
      Icon: CalendarClock,
      accent: theme.primary,
      accentBg: theme.primaryFixed,
    };
  }, [activeSection, monthFilter, yearFilter, theme]);

  const sourceList: Job[] = useMemo(() => {
    if (activeSection === 'unpaid') return awaitingPaymentJobs;
    if (activeSection === 'paid') {
      return jobs
        .filter((j) => {
          if (j.status !== 'PAID') return false;
          const paidDate = j.paidAt || j.startDate;
          if (monthFilter) return paidDate.startsWith(monthFilter);
          if (yearFilter) return paidDate.startsWith(`${yearFilter}-`);
          return true;
        })
        .sort((a, b) =>
          (b.paidAt || b.startDate).localeCompare(a.paidAt || a.startDate)
        );
    }
    return upcomingAndActiveJobs;
  }, [
    activeSection,
    awaitingPaymentJobs,
    jobs,
    monthFilter,
    yearFilter,
    upcomingAndActiveJobs,
  ]);

  const filteredList = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sourceList;
    return sourceList.filter(
      (j) =>
        j.jobName.toLowerCase().includes(q) ||
        (j.note || '').toLowerCase().includes(q)
    );
  }, [sourceList, query]);

  const totalAmount = useMemo(
    () => filteredList.reduce((sum, j) => sum + j.grandTotal, 0),
    [filteredList]
  );

  const monthSections = useMemo<MonthSection[]>(() => {
    const map = new Map<string, Job[]>();
    for (const job of filteredList) {
      const refDate =
        activeSection === 'paid' ? job.paidAt || job.startDate : job.startDate;
      const monthKey = refDate.slice(0, 7) || 'Khác';
      const arr = map.get(monthKey);
      if (arr) {
        arr.push(job);
      } else {
        map.set(monthKey, [job]);
      }
    }

    const keys = Array.from(map.keys()).sort((a, b) =>
      activeSection === 'paid' ? b.localeCompare(a) : a.localeCompare(b)
    );

    return keys.map((monthKey) => {
      const data = map.get(monthKey) ?? [];
      return {
        monthKey,
        title: formatMonthTitle(monthKey),
        subtotal: data.reduce((sum, j) => sum + j.grandTotal, 0),
        data,
      };
    });
  }, [filteredList, activeSection]);

  const handleBulkSettle = () => {
    if (awaitingPaymentJobs.length === 0) return;
    const count = awaitingPaymentJobs.length;
    const sum = awaitingPaymentJobs.reduce((s, j) => s + j.grandTotal, 0);
    showConfirm({
      title: 'Đánh dấu tất cả đã nhận?',
      message: `Chuyển toàn bộ ${count} công việc (${formatVnd(sum)}) sang trạng thái Đã nhận lương?`,
      confirmText: 'Xác nhận đã nhận',
      cancelText: 'Hủy',
      onConfirm: async () => {
        await markAllUnpaidAsPaid();
        showNotification({
          type: 'success',
          title: 'Đã cập nhật trạng thái lương',
          message: `Đã đánh dấu ${count} công việc là Đã nhận.`,
        });
      },
    });
  };

  const { Icon } = meta;

  return (
    <View style={[styles.container, { backgroundColor: theme.surface }]}>
      <HopeAmbientBackground />
      {/* Top Navigation Header */}
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + 10,
            backgroundColor: theme.surfaceContainerLowest,
            borderBottomColor: theme.surfaceContainer,
          },
        ]}
      >
        <Pressable
          accessibilityLabel="Quay lại"
          onPress={() => router.back()}
          style={[
            styles.backBtn,
            { backgroundColor: theme.surfaceContainer },
          ]}
        >
          <ArrowLeft size={19} color={theme.onSurface} strokeWidth={2.3} />
        </Pressable>

        <View style={styles.headerCenter}>
          <Text
            numberOfLines={1}
            style={[styles.headerTitle, { color: theme.onSurface }]}
          >
            {meta.title}
          </Text>
          <Text
            numberOfLines={1}
            style={[styles.headerSubtitle, { color: theme.onSurfaceVariant }]}
          >
            {filteredList.length} công việc •{' '}
            {isSalaryMasked ? '•••••••• đ' : formatVnd(totalAmount)}
          </Text>
        </View>

        <View style={[styles.headerBadge, { backgroundColor: meta.accentBg }]}>
          <Icon size={16} color={meta.accent} strokeWidth={2.3} />
        </View>
      </View>

      {/* Search & Optional Bulk Action */}
      <View style={styles.controlsWrap}>
        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: theme.surfaceContainerLowest,
              borderColor: theme.outlineVariant,
            },
          ]}
        >
          <Search size={16} color={theme.outline} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Tìm theo tên công việc hoặc địa điểm..."
            placeholderTextColor={theme.outline}
            style={[styles.searchInput, { color: theme.onSurface }]}
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <X size={15} color={theme.outline} />
            </Pressable>
          )}
        </View>

        {activeSection === 'unpaid' && awaitingPaymentJobs.length > 0 && (
          <Pressable
            onPress={handleBulkSettle}
            style={({ pressed }) => [
              styles.bulkBtn,
              {
                backgroundColor: theme.statusPaidBg,
                borderColor: theme.statusPaid,
              },
              pressed && { opacity: 0.85 },
            ]}
          >
            <CheckCircle2 size={15} color={theme.statusPaid} />
            <Text style={[styles.bulkBtnText, { color: theme.statusPaid }]}>
              Đánh dấu tất cả ({awaitingPaymentJobs.length}) là Đã nhận
            </Text>
          </Pressable>
        )}
      </View>

      {/* Grouped Job List by Month Milestone */}
      <SectionList
        sections={monthSections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Math.max(insets.bottom, 20) + 24 },
        ]}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        SectionSeparatorComponent={() => <View style={{ height: 8 }} />}
        ListEmptyComponent={
          <EmptyState
            style={{ marginTop: 12, padding: 24 }}
            message={
              query.trim()
                ? 'Không tìm thấy công việc phù hợp với từ khóa.'
                : 'Chưa có công việc nào trong mục này.'
            }
          />
        }
        renderSectionHeader={({ section: group }) => (
          <View style={styles.monthHeaderRow}>
            <View
              style={[
                styles.monthBadge,
                {
                  backgroundColor: theme.surfaceContainerLowest,
                  borderColor: theme.outlineVariant,
                },
              ]}
            >
              <Calendar size={13} color={meta.accent} />
              <Text
                numberOfLines={1}
                style={[styles.monthTitle, { color: theme.onSurface }]}
              >
                {group.title}
              </Text>
              <View
                style={[styles.monthCountPill, { backgroundColor: meta.accentBg }]}
              >
                <Text
                  numberOfLines={1}
                  style={[styles.monthCountText, { color: meta.accent }]}
                >
                  {group.data.length}
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.monthLine,
                { backgroundColor: theme.outlineVariant },
              ]}
            />

            <Text
              numberOfLines={1}
              style={[
                styles.monthSubtotal,
                { color: theme.onSurfaceVariant },
              ]}
            >
              {isSalaryMasked ? '•••••• đ' : formatVnd(group.subtotal)}
            </Text>
          </View>
        )}
        renderItem={({ item }) => (
          <JobHorizontalCard
            job={item}
            variant={meta.variant}
            onPress={openJobDetail}
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
    gap: 2,
  },
  headerTitle: {
    fontSize: 16.5,
    fontWeight: '800',
  },
  headerSubtitle: {
    fontSize: 12,
    fontWeight: '600',
  },
  headerBadge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlsWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 10,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '500',
    paddingVertical: 0,
  },
  bulkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  bulkBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  monthHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 6,
    marginBottom: 4,
  },
  monthBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  monthTitle: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  monthCountPill: {
    minWidth: 20,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthCountText: {
    fontSize: 11,
    fontWeight: '800',
  },
  monthLine: {
    flex: 1,
    height: 1,
    opacity: 0.55,
  },
  monthSubtotal: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  emptyBox: {
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    marginTop: 12,
  },
  emptyText: {
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 20,
  },
});
