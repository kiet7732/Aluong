import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import {
  Calendar,
  CalendarClock,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  Leaf,
  Settings,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { JobHorizontalCard } from '../../components/JobHorizontalCard';
import { EmptyState, SectionHeader } from '../../components/ui';
import { UpdateHeaderButton } from '../../components/UpdateHeaderButton';
import { useApp } from '../../context/AppContext';
import {
  formatDateRangeShort,
  formatVnd,
} from '../../utils/formatters';
import { diffInCalendarDays } from '../../utils/jobCalculator';

export default function HomeScreen() {
  const {
    theme,
    jobs,
    isLoading,
    paidThisMonthTotal,
    upcomingAndActiveJobs,
    awaitingPaymentJobs,
    openJobDetail,
    openSettings,
    isSalaryMasked,
    setSalaryMasked,
    todayIso,
    sessionQuote,
    user,
    isDemoMode,
  } = useApp();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  // Scope Home hero salary strictly to the active calendar month (auto-resets to 0 on month rollover)
  const currentMonthPrefix = todayIso.slice(0, 7);
  const currentMonthStartIso = `${currentMonthPrefix}-01`;
  const currentMonthEndIso = `${currentMonthPrefix}-31`;
  const currentMonthJobs = useMemo(
    () =>
      jobs.filter(
        (j) =>
          j.startDate <= currentMonthEndIso &&
          j.endDate >= currentMonthStartIso
      ),
    [jobs, currentMonthStartIso, currentMonthEndIso]
  );
  const unpaidThisMonthTotal = useMemo(
    () =>
      currentMonthJobs
        .filter((j) => j.status === 'UNPAID')
        .reduce((sum, j) => sum + j.grandTotal, 0),
    [currentMonthJobs]
  );

  const [yearPart, monthPart] = todayIso.split('-');
  const monthLabel = `Tháng ${Number(monthPart) || new Date().getMonth() + 1}, ${yearPart || new Date().getFullYear()}`;
  const heroTextColor = theme.isDark ? '#FFFFFF' : theme.onPrimary;

  // Priority spotlight: active today (daysUntil = 0) > tomorrow (1) > day after tomorrow (2)
  const spotlightInfo = useMemo(() => {
    const candidates: {
      job: (typeof jobs)[number];
      kind: 'active' | 'upcoming';
      daysUntil: number;
      firstTime: string;
    }[] = [];

    for (const job of jobs) {
      const firstTime = job.shifts[0]?.timeRange || '23:59';
      if (job.startDate <= todayIso && job.endDate >= todayIso) {
        candidates.push({ job, kind: 'active', daysUntil: 0, firstTime });
      } else if (job.startDate > todayIso) {
        const diff = diffInCalendarDays(todayIso, job.startDate);
        if (diff >= 1 && diff <= 2) {
          candidates.push({ job, kind: 'upcoming', daysUntil: diff, firstTime });
        }
      }
    }

    candidates.sort((a, b) => {
      if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
      return a.firstTime.localeCompare(b.firstTime);
    });

    if (candidates.length === 0) return null;
    return {
      primary: candidates[0],
      nextUp: candidates[1] ?? null,
    };
  }, [jobs, todayIso]);

  const spotlightJobId = spotlightInfo?.primary.job.id ?? null;

  // Exclude the spotlighted job from Home sections to avoid duplicating it on the same screen
  const homeUpcomingJobs = useMemo(
    () =>
      spotlightJobId
        ? upcomingAndActiveJobs.filter((j) => j.id !== spotlightJobId)
        : upcomingAndActiveJobs,
    [upcomingAndActiveJobs, spotlightJobId]
  );

  // On Home, only show finished (past) unpaid jobs in "Đang chờ nhận lương"
  // (exclude upcoming/in-progress jobs and the spotlighted job)
  const homeAwaitingJobs = useMemo(
    () =>
      awaitingPaymentJobs.filter(
        (j) => j.endDate < todayIso && j.id !== spotlightJobId
      ),
    [awaitingPaymentJobs, todayIso, spotlightJobId]
  );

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
        {/* Top Greeting & Settings Control */}
        <View style={styles.headerRow}>
          <View style={styles.greetingWrap}>
            <Text
              numberOfLines={1}
              ellipsizeMode="tail"
              style={[styles.greetingTitle, { color: theme.onSurface }]}
            >
              {(() => {
                if (isDemoMode) return 'Tài khoản Demo ✨';
                const cleanName = user?.displayName?.trim() || '';
                if (!cleanName) return 'Xin chào ✨';
                const parts = cleanName.split(/\s+/).filter(Boolean);
                const shortName = parts[parts.length - 1] || cleanName;
                return `Xin chào, ${shortName} ✨`;
              })()}
            </Text>
            <View style={styles.dateRow}>
              <Calendar size={14} color={theme.primary} />
              <Text
                style={[styles.dateText, { color: theme.onSurfaceVariant }]}
              >
                {monthLabel}
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <UpdateHeaderButton size={44} />
            <Pressable
              accessibilityLabel="Cài đặt hệ thống"
              onPress={openSettings}
              style={({ pressed }) => [
                styles.settingsBtn,
                {
                  backgroundColor: theme.surfaceContainerLowest,
                  shadowColor: theme.onSurface,
                },
                pressed && { transform: [{ scale: 0.94 }] },
              ]}
            >
              <Settings size={21} color={theme.onSurface} strokeWidth={2} />
              <View
                style={[
                  styles.settingsDot,
                  {
                    backgroundColor: theme.primaryContainer,
                    borderColor: theme.surfaceContainerLowest,
                  },
                ]}
              />
            </Pressable>
          </View>
        </View>

        {/* Hero Salary Summary Card */}
        <LinearGradient
          colors={theme.heroGradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            styles.heroCard,
            { shadowColor: theme.shadowColor },
          ]}
        >
          {/* Ambient decor circles */}
          <View style={styles.heroBlobTop} />
          <View style={styles.heroBlobBottom} />

          {/* Top Label Row */}
          <View style={styles.heroTopRow}>
            <View style={styles.heroBadge}>
              <Clock size={13} color={heroTextColor} />
              <Text style={[styles.heroBadgeText, { color: heroTextColor }]}>
                LƯƠNG CHƯA NHẬN THÁNG NÀY
              </Text>
            </View>
            <Pressable
              accessibilityLabel={
                isSalaryMasked ? 'Hiện số tiền' : 'Ẩn số tiền'
              }
              hitSlop={10}
              onPress={() => setSalaryMasked(!isSalaryMasked)}
              style={({ pressed }) => [
                styles.heroEyeBtn,
                pressed && { opacity: 0.7 },
              ]}
            >
              {isSalaryMasked ? (
                <EyeOff size={18} color={heroTextColor} />
              ) : (
                <Eye size={18} color={heroTextColor} />
              )}
            </Pressable>
          </View>

          {/* Main Unpaid Balance (Current Month — auto-resets to 0 on new month) */}
          <View style={styles.heroAmountWrap}>
            {isLoading ? (
              <ActivityIndicator color={heroTextColor} />
            ) : (
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                style={[styles.heroAmount, { color: heroTextColor }]}
              >
                {isSalaryMasked
                  ? '•••••••• đ'
                  : formatVnd(unpaidThisMonthTotal)}
              </Text>
            )}
          </View>

          {/* Bottom Summary Strip */}
          <View style={styles.heroFooter}>
            <View>
              <Text style={styles.heroFooterLabel}>Đã nhận tháng này</Text>
              <Text
                style={[styles.heroFooterValue, { color: heroTextColor }]}
              >
                {isSalaryMasked
                  ? '•••••••• đ'
                  : formatVnd(paidThisMonthTotal)}
              </Text>
            </View>
          </View>
        </LinearGradient>

        {/* Spotlight Card: Active Today or Upcoming within 2 Days (Nearest Priority) */}
        {spotlightInfo && (() => {
          const { primary, nextUp } = spotlightInfo;
          const isActiveNow = primary.kind === 'active';
          const spotlightGradient: readonly [string, string] = isActiveNow
            ? theme.isDark
              ? ['#047857', '#0D9488']
              : ['#059669', '#10B981']
            : theme.isDark
              ? ['#4F46E5', '#7C3AED']
              : ['#6366F1', '#8B5CF6'];
          const badgeLabel = isActiveNow
            ? 'ĐANG LÀM HÔM NAY'
            : primary.daysUntil === 1
              ? 'SẮP LÀM • NGÀY MAI'
              : 'SẮP LÀM • CÒN 2 NGÀY';

          return (
            <Pressable
              onPress={() => openJobDetail(primary.job)}
              style={({ pressed }) => [pressed && { opacity: 0.92 }]}
            >
              <LinearGradient
                colors={spotlightGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[
                  styles.spotlightCard,
                  {
                    shadowColor: isActiveNow ? '#059669' : '#6366F1',
                  },
                ]}
              >
                <View style={styles.spotlightTopRow}>
                  <View style={styles.spotlightBadge}>
                    <View
                      style={[
                        styles.spotlightDot,
                        { backgroundColor: isActiveNow ? '#6EE7B7' : '#DDD6FE' },
                      ]}
                    />
                    <Text style={styles.spotlightBadgeText}>{badgeLabel}</Text>
                  </View>

                  <View style={styles.spotlightDatePill}>
                    <CalendarClock size={12} color="#FFFFFF" />
                    <Text style={styles.spotlightDateText}>
                      {formatDateRangeShort(
                        primary.job.startDate,
                        primary.job.endDate
                      )}
                    </Text>
                  </View>
                </View>

                <View style={styles.spotlightMainRow}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text
                      numberOfLines={1}
                      style={styles.spotlightTitle}
                    >
                      {primary.job.jobName}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={styles.spotlightShifts}
                    >
                      {primary.job.shifts
                        .map((s) => `${s.shiftName} (${s.timeRange})`)
                        .join(' • ')}
                    </Text>
                  </View>

                  <View style={styles.spotlightAmountCol}>
                    <Text style={styles.spotlightAmount}>
                      {isSalaryMasked
                        ? '•••••• đ'
                        : formatVnd(primary.job.dailyTotal)}
                    </Text>
                    <Text style={styles.spotlightAmountSub}>/ngày</Text>
                  </View>
                </View>

                {nextUp && (
                  <View style={styles.spotlightNextBar}>
                    <Text
                      numberOfLines={1}
                      style={styles.spotlightNextText}
                    >
                      Tiếp theo{' '}
                      {nextUp.daysUntil === 0
                        ? 'hôm nay'
                        : nextUp.daysUntil === 1
                          ? 'ngày mai'
                          : '2 ngày tới'}
                      : {nextUp.job.jobName} (
                      {nextUp.job.shifts[0]?.timeRange || ''})
                    </Text>
                    <ChevronRight size={14} color="rgba(255,255,255,0.85)" />
                  </View>
                )}
              </LinearGradient>
            </Pressable>
          );
        })()}

        {/* Section 1: Lịch sắp tới & Đang làm */}
        <View style={styles.section}>
          <SectionHeader
            title="Lịch sắp tới & Đang làm"
            count={homeUpcomingJobs.length}
            countBackgroundColor={theme.secondaryFixed}
            countTextColor={theme.onSecondaryFixed}
            actionLabel="Tất cả"
            onActionPress={() => router.push('/jobs-list?section=upcoming')}
          />

          <View style={styles.cardStack}>
            {homeUpcomingJobs.length === 0 ? (
              <EmptyState
                message={
                  upcomingAndActiveJobs.length > 0
                    ? 'Ca làm gần nhất đang hiển thị nổi bật ở phía trên.'
                    : 'Chưa có ca làm sắp tới. Nhấn nút ✨ bên dưới để thêm nhanh!'
                }
              />
            ) : (
              homeUpcomingJobs.slice(0, 4).map((job) => (
                <JobHorizontalCard
                  key={job.id}
                  job={job}
                  variant="upcoming"
                  onPress={openJobDetail}
                />
              ))
            )}
          </View>
        </View>

        {/* Section 2: Đang chờ nhận lương */}
        <View style={styles.section}>
          <SectionHeader
            title="Đang chờ nhận lương"
            count={homeAwaitingJobs.length}
            countBackgroundColor={theme.statusUnpaidBg}
            countTextColor={theme.statusUnpaid}
            actionLabel="Tất cả"
            onActionPress={() => router.push('/jobs-list?section=unpaid')}
          />

          <View style={styles.cardStack}>
            {homeAwaitingJobs.length === 0 ? (
              <EmptyState
                message="Tuyệt vời! Bạn không còn khoản lương nào bị trễ 🎉"
                textStyle={{ color: theme.statusPaid, fontWeight: '600' }}
              />
            ) : (
              homeAwaitingJobs.slice(0, 4).map((job) => (
                <JobHorizontalCard
                  key={job.id}
                  job={job}
                  variant="unpaid"
                  onPress={openJobDetail}
                />
              ))
            )}
          </View>
        </View>

        {/* Daily Affirmation Tip */}
        <View
          style={[
            styles.tipCard,
            { backgroundColor: theme.surfaceContainerLow },
          ]}
        >
          <View
            style={[
              styles.tipIcon,
              { backgroundColor: theme.secondaryFixed },
            ]}
          >
            <Leaf size={20} color={theme.secondary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.tipTitle, { color: theme.onSurface }]}>
              Giữ năng lượng tích cực!
            </Text>
            <Text
              style={[styles.tipBody, { color: theme.onSurfaceVariant }]}
            >
              “{sessionQuote.text}”
            </Text>
            {Boolean(sessionQuote.author) && (
              <Text style={[styles.tipAuthor, { color: theme.outline }]}>
                — {sessionQuote.author}
              </Text>
            )}
          </View>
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
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 16,
  },
  greetingWrap: {
    flex: 1,
    minWidth: 0,
  },
  greetingTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 3,
  },
  dateText: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  settingsBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  settingsDot: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  heroCard: {
    borderRadius: 22,
    padding: 20,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.28,
    shadowRadius: 24,
    elevation: 8,
  },
  heroBlobTop: {
    position: 'absolute',
    top: -36,
    right: -36,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  heroBlobBottom: {
    position: 'absolute',
    bottom: 20,
    right: 28,
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(0,0,0,0.08)',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroEyeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.14)',
  },
  heroBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  heroAmountWrap: {
    marginVertical: 14,
  },
  heroAmount: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  heroFooter: {
    marginHorizontal: -20,
    marginBottom: -20,
    paddingHorizontal: 20,
    paddingVertical: 13,
    backgroundColor: 'rgba(255,255,255,0.14)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroFooterLabel: {
    fontSize: 10.5,
    color: 'rgba(255,255,255,0.85)',
    fontWeight: '500',
  },
  heroFooterValue: {
    fontSize: 14.5,
    fontWeight: '700',
    marginTop: 1,
  },
  heroCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  heroCtaText: {
    fontSize: 12,
    fontWeight: '700',
  },
  progressCard: {
    marginTop: 14,
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  progressLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  progressIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  progressSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
  progressRight: {
    width: 86,
    alignItems: 'flex-end',
    gap: 5,
  },
  progressRatio: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  progressBarBg: {
    width: '100%',
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 999,
  },
  section: {
    marginTop: 22,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  countPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  countPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  sectionLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  sectionLinkText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  sectionTotal: {
    fontSize: 14,
    fontWeight: '800',
  },
  cardStack: {
    gap: 10,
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
  tipCard: {
    marginTop: 22,
    borderRadius: 18,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  tipIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  tipBody: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  spotlightCard: {
    marginTop: 14,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 10,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 6,
  },
  spotlightTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  spotlightBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  spotlightDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  spotlightBadgeText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  spotlightDatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.16)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  spotlightDateText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  spotlightMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  spotlightTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  spotlightShifts: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 12.5,
    fontWeight: '600',
  },
  spotlightAmountCol: {
    alignItems: 'flex-end',
  },
  spotlightAmount: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  spotlightAmountSub: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 10.5,
    fontWeight: '600',
  },
  spotlightNextBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)',
  },
  spotlightNextText: {
    flex: 1,
    color: 'rgba(255,255,255,0.9)',
    fontSize: 11.5,
    fontWeight: '600',
  },
  tipAuthor: {
    fontSize: 11,
    fontWeight: '600',
    fontStyle: 'italic',
    marginTop: 4,
  },
});
