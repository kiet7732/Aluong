import React, { useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Bell,
  Check,
  ChevronRight,
  Clock,
  Cloud,
  CloudDownload,
  FlaskConical,
  LogOut,
  Moon,
  Palette,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Sprout,
  Sun,
  User,
  X,
} from 'lucide-react-native';
import { ToastBannerOverlay } from './AppNotification';
import { THEME_LIST, ThemeId } from '../constants/themes';
import { useApp } from '../context/AppContext';
import { useNotification } from '../context/NotificationContext';
import { useSwipeDownSheet } from '../hooks/useSwipeDownSheet';
import { exportJobsAsCsv, exportJobsAsJson } from '../services/exportCsv';
import { isAuthCancelledError } from '../services/firebase';
import {
  getUpcomingReminderCount,
  openAppSystemSettings,
  requestNotificationPermission,
  syncShiftReminders,
} from '../services/notifications';

function ThemeIcon({ id, color }: { id: ThemeId; color: string }) {
  if (id === 'sunrise') return <Sun size={14} color={color} strokeWidth={2.4} />;
  if (id === 'emerald') return <Sprout size={14} color={color} strokeWidth={2.4} />;
  if (id === 'midnight') return <Moon size={14} color={color} strokeWidth={2.4} />;
  return <Cloud size={14} color={color} strokeWidth={2.4} />;
}

function formatSyncTime(ts: number | null): string {
  if (!ts) return 'Chưa đồng bộ lần nào';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `Lúc ${hh}:${mm} hôm nay`;
}

export function SettingsModal() {
  const {
    theme,
    themeId,
    setThemeId,
    isSettingsOpen,
    closeSettings,
    reminderEnabled,
    setReminderEnabled,
    ambientEffectsEnabled,
    setAmbientEffectsEnabled,
    jobs,
    user,
    authMode: sessionAuthMode,
    isDemoMode,
    exitDemoMode,
    isCloudConfigured,
    syncState,
    lastSyncedAt,
    syncNow,
    getPendingSyncCount,
    signInGoogle,
    signOutAccount,
  } = useApp();
  const { showNotification, showConfirm } = useNotification();

  const [authLoading, setAuthLoading] = useState(false);
  const { translateY, panHandlers } = useSwipeDownSheet({
    visible: isSettingsOpen,
    onClose: closeSettings,
  });

  const handleGoogleLogin = async () => {
    setAuthLoading(true);
    try {
      await signInGoogle();
      closeSettings();
      showNotification({
        type: 'success',
        title: 'Đăng nhập Google thành công',
        message: 'Đang mã hóa và đồng bộ lịch làm việc lên đám mây.',
      });
    } catch (err) {
      // Silently ignore user cancellation (Chrome Custom Tab closed/back pressed)
      if (isAuthCancelledError(err)) return;
      const msg =
        err instanceof Error ? err.message : 'Đăng nhập Google thất bại.';
      showNotification({
        type: 'error',
        title: 'Đăng nhập Google thất bại',
        message: msg,
      });
    } finally {
      setAuthLoading(false);
    }
  };

  const upcomingReminderCount = getUpcomingReminderCount(jobs);

  const handleExportBackup = async () => {
    const res = await exportJobsAsCsv(jobs);
    showNotification({
      type: res.ok ? 'success' : 'error',
      title: res.title,
      message: res.message,
    });
  };

  const handleExportJsonBackup = async () => {
    const res = await exportJobsAsJson(jobs, themeId);
    showNotification({
      type: res.ok ? 'success' : 'error',
      title: res.title,
      message: res.message,
    });
  };

  const handleToggleReminder = async (enabled: boolean) => {
    if (enabled) {
      const outcome = await requestNotificationPermission();
      if (outcome === 'denied') {
        setReminderEnabled(false);
        showConfirm({
          title: 'Chưa cấp quyền Thông báo',
          message:
            'Ứng dụng cần quyền Thông báo của hệ thống để nhắc bạn trước giờ làm 3 tiếng. Mở Cài đặt thiết bị để bật quyền?',
          confirmText: 'Mở Cài đặt',
          cancelText: 'Để sau',
          onConfirm: () => {
            openAppSystemSettings();
          },
        });
        return;
      }
    }

    setReminderEnabled(enabled);
    showNotification({
      type: 'info',
      title: enabled ? 'Đã bật nhắc trước giờ làm 3 tiếng' : 'Đã tắt nhắc giờ làm',
      message: enabled
        ? `Áp dụng cho ${upcomingReminderCount} ca làm sắp tới.`
        : 'Đã hủy toàn bộ lịch nhắc thông báo trên thiết bị.',
    });
    // Schedule/cancel OS alarms asynchronously so UI & toast respond in 0ms
    void syncShiftReminders(jobs, enabled);
  };

  const syncLabel =
    syncState === 'syncing'
      ? 'Đang đồng bộ...'
      : syncState === 'offline'
        ? 'Chế độ ngoại tuyến'
        : 'Đã đồng bộ đám mây';

  const syncColor =
    syncState === 'offline'
      ? theme.statusUnpaid
      : syncState === 'syncing'
        ? theme.primary
        : theme.statusPaid;

  return (
    <Modal
      visible={isSettingsOpen}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={closeSettings}
    >
      <View
        style={[
          styles.overlay,
          theme.isDark && { backgroundColor: 'rgba(2, 6, 15, 0.74)' },
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={closeSettings} />

        <Animated.View
          style={[
            styles.dialogShadow,
            {
              shadowColor: theme.shadowColor,
              transform: [{ translateY }],
            },
          ]}
        >
          <BlurView
            intensity={Platform.OS === 'ios' ? 75 : 95}
            tint={theme.isDark ? 'dark' : 'light'}
            style={[
              styles.dialogGlass,
              {
                backgroundColor: theme.glassBackground,
                borderColor: theme.glassBorder,
              },
            ]}
          >
            {/* Swipe-Down Top Handle Zone */}
            <View
              {...panHandlers}
              style={{ alignItems: 'center', paddingTop: 10, paddingBottom: 4 }}
            >
              <View
                style={[
                  styles.notch,
                  { backgroundColor: theme.primaryFixed, marginBottom: 0 },
                ]}
              />
            </View>

            <ScrollView
              bounces={false}
              overScrollMode="never"
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[styles.scrollContent, { paddingTop: 4 }]}
            >

              {/* 1. Modal Header */}
              <View style={styles.header}>
                <View style={styles.headerLeft}>
                  <View
                    style={[
                      styles.headerIconBox,
                      { backgroundColor: theme.primaryFixed },
                    ]}
                  >
                    <SlidersHorizontal
                      size={16}
                      color={theme.primary}
                      strokeWidth={2.3}
                    />
                  </View>
                  <Text
                    style={[styles.headerTitle, { color: theme.onSurface }]}
                  >
                    Cài đặt hệ thống
                  </Text>
                </View>

                <Pressable
                  onPress={closeSettings}
                  style={[
                    styles.closeBtn,
                    { backgroundColor: theme.surfaceContainer },
                  ]}
                >
                  <X size={16} color={theme.onSurfaceVariant} strokeWidth={2.4} />
                </Pressable>
              </View>

              {/* 2. Account & Cloud Sync Card */}
              <View
                style={[
                  styles.accountCard,
                  {
                    backgroundColor: theme.surfaceContainerLowest,
                    borderColor: theme.outlineVariant,
                  },
                ]}
              >
                {isDemoMode ? (
                  /* Ephemeral Demo Account View */
                  <View style={{ gap: 10 }}>
                    <View style={styles.accountTopRow}>
                      <View style={styles.accountLeft}>
                        <View
                          style={[
                            styles.avatar,
                            {
                              backgroundColor: theme.primaryFixed,
                              borderColor: theme.primary,
                            },
                          ]}
                        >
                          <FlaskConical size={20} color={theme.primary} />
                        </View>
                        <View style={styles.accountInfo}>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.accountName,
                              { color: theme.onSurface },
                            ]}
                          >
                            Tài khoản Demo
                          </Text>
                          <Text
                            numberOfLines={2}
                            style={[
                              styles.accountEmail,
                              { color: theme.onSurfaceVariant },
                            ]}
                          >
                            Chế độ trải nghiệm dữ liệu mẫu • Không ghi nhớ đăng nhập & không lưu vào bộ nhớ thật
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.syncActionsRow,
                        { borderTopColor: theme.surfaceContainer },
                      ]}
                    >
                      <Text
                        style={[
                          styles.lastSyncText,
                          { color: theme.primary },
                        ]}
                      >
                        {jobs.length} lịch mẫu đang nạp
                      </Text>

                      <Pressable
                        onPress={() => {
                          exitDemoMode();
                          showNotification({
                            type: 'info',
                            title: 'Đã thoát Tài khoản Demo',
                            message:
                              'Đã quay về màn hình đăng nhập. Dữ liệu demo đã được xóa khỏi phiên tạm.',
                          });
                        }}
                        style={[
                          styles.syncNowBtn,
                          { backgroundColor: theme.statusUnpaidBg },
                        ]}
                      >
                        <LogOut size={12} color={theme.statusUnpaid} />
                        <Text
                          style={[
                            styles.syncNowText,
                            { color: theme.statusUnpaid },
                          ]}
                        >
                          Thoát Demo
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ) : user ? (
                  /* Signed-In View */
                  <View style={{ gap: 10 }}>
                    <View style={styles.accountTopRow}>
                      <View style={styles.accountLeft}>
                        <View
                          style={[
                            styles.avatar,
                            {
                              backgroundColor: theme.primaryContainer,
                              borderColor: theme.primaryFixed,
                            },
                          ]}
                        >
                          <User size={22} color={theme.onPrimary} />
                          <View
                            style={[
                              styles.onlineDot,
                              {
                                backgroundColor: syncColor,
                                borderColor: theme.surfaceContainerLowest,
                              },
                            ]}
                          />
                        </View>
                        <View style={styles.accountInfo}>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.accountName,
                              { color: theme.onSurface },
                            ]}
                          >
                            {user.displayName}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.accountEmail,
                              { color: theme.onSurfaceVariant },
                            ]}
                          >
                            {user.email}
                          </Text>
                          <View style={styles.cloudRow}>
                            <View
                              style={[
                                styles.cloudDot,
                                { backgroundColor: syncColor },
                              ]}
                            />
                            <Text
                              numberOfLines={1}
                              style={[styles.cloudStatus, { color: syncColor, flexShrink: 1 }]}
                            >
                              {syncLabel} • 🔒 E2EE
                            </Text>
                          </View>
                        </View>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.syncActionsRow,
                        {
                          borderTopColor: theme.surfaceContainer,
                          flexDirection: 'column',
                          alignItems: 'stretch',
                          gap: 6,
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.lastSyncText,
                          { color: theme.outline },
                        ]}
                      >
                        Đồng bộ gần nhất: {formatSyncTime(lastSyncedAt)}
                      </Text>

                      <View style={[styles.syncBtns, { width: '100%' }]}>
                        <Pressable
                          onPress={() => void syncNow()}
                          disabled={syncState === 'syncing'}
                          style={[
                            styles.syncNowBtn,
                            {
                              flex: 1,
                              justifyContent: 'center',
                              backgroundColor: theme.primaryFixed,
                            },
                          ]}
                        >
                          {syncState === 'syncing' ? (
                            <ActivityIndicator
                              size="small"
                              color={theme.primary}
                            />
                          ) : (
                            <>
                              <RefreshCw size={12} color={theme.primary} />
                              <Text
                                numberOfLines={1}
                                style={[
                                  styles.syncNowText,
                                  { color: theme.primary },
                                ]}
                              >
                                Đồng bộ ngay
                              </Text>
                            </>
                          )}
                        </Pressable>

                        <Pressable
                          onPress={() => {
                            void (async () => {
                              const pendingCount = await getPendingSyncCount();
                              if (pendingCount > 0) {
                                showConfirm({
                                  title: `Còn ${pendingCount} thay đổi chưa đồng bộ`,
                                  message:
                                    'Khi đăng xuất, toàn bộ dữ liệu tài khoản này trên máy sẽ được xóa sạch để bảo mật. Bạn muốn đồng bộ trước hay xóa ngay?',
                                  confirmText: 'Đồng bộ & Đăng xuất',
                                  cancelText: 'Xóa máy & Đăng xuất',
                                  destructive: false,
                                  onConfirm: async () => {
                                    await signOutAccount({
                                      syncBeforeSignOut: true,
                                    });
                                    showNotification({
                                      type: 'success',
                                      title: 'Đã đồng bộ & đăng xuất',
                                      message:
                                        'Dữ liệu đã sao lưu lên Cloud và xóa sạch khỏi bộ nhớ tạm thiết bị.',
                                    });
                                  },
                                  onCancel: async () => {
                                    await signOutAccount({
                                      syncBeforeSignOut: false,
                                    });
                                    showNotification({
                                      type: 'info',
                                      title: 'Đã đăng xuất & xóa dữ liệu máy',
                                      message:
                                        'Toàn bộ bản ghi của tài khoản đã được xóa sạch khỏi thiết bị.',
                                    });
                                  },
                                });
                              } else {
                                showConfirm({
                                  title: 'Đăng xuất tài khoản?',
                                  message:
                                    'Toàn bộ bản ghi của tài khoản này sẽ được xóa khỏi máy để bảo mật (dữ liệu đã sao lưu an toàn trên Cloud).',
                                  confirmText: 'Đăng xuất',
                                  cancelText: 'Ở lại',
                                  destructive: true,
                                  onConfirm: async () => {
                                    await signOutAccount();
                                    showNotification({
                                      type: 'info',
                                      title: 'Đã đăng xuất an toàn',
                                      message:
                                        'Đã xóa dữ liệu tạm khỏi thiết bị. Đăng nhập lại cùng Gmail để khôi phục.',
                                    });
                                  },
                                });
                              }
                            })();
                          }}
                          style={[
                            styles.logoutBtn,
                            {
                              flex: 1,
                              justifyContent: 'center',
                              backgroundColor: theme.dangerBg,
                            },
                          ]}
                        >
                          <LogOut size={12} color={theme.danger} />
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.logoutText,
                              { color: theme.danger },
                            ]}
                          >
                            Đăng xuất
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                ) : (
                  /* Local Mode / Signed-Out View */
                  <View style={styles.signedOutBox}>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <View
                        style={[
                          styles.localStatusBadge,
                          {
                            backgroundColor: theme.primaryFixed,
                            flexShrink: 1,
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.localStatusBadgeText,
                            { color: theme.primary },
                          ]}
                        >
                          📱 Chế độ Local
                        </Text>
                      </View>

                      <Pressable
                        onPress={() =>
                          showConfirm({
                            title: 'Thoát chế độ cục bộ?',
                            message:
                              'Bạn sẽ quay về màn hình đăng nhập. Dữ liệu đã lưu trên thiết bị vẫn được giữ nguyên.',
                            confirmText: 'Đăng xuất',
                            cancelText: 'Ở lại',
                            destructive: true,
                            onConfirm: async () => {
                              await signOutAccount();
                              showNotification({
                                type: 'info',
                                title: 'Đã thoát chế độ cục bộ',
                                message:
                                  'Dữ liệu cục bộ vẫn được giữ nguyên trên thiết bị.',
                              });
                            },
                          })
                        }
                        style={[
                          styles.logoutBtn,
                          { backgroundColor: theme.dangerBg },
                        ]}
                      >
                        <LogOut size={12} color={theme.danger} />
                        <Text
                          style={[
                            styles.logoutText,
                            { color: theme.danger },
                          ]}
                        >
                          Đăng xuất
                        </Text>
                      </Pressable>
                    </View>
                    <Text
                      style={[
                        styles.signedOutSub,
                        { color: theme.onSurfaceVariant },
                      ]}
                    >
                      {isCloudConfigured
                        ? 'Đăng nhập Gmail để sao lưu & đồng bộ ngay toàn bộ lịch hiện có lên Firestore.'
                        : 'Chế độ cục bộ (Chưa cấu hình Firebase) — điền EXPO_PUBLIC_FIREBASE_* trong .env để bật sao lưu đám mây.'}
                    </Text>

                    {/* Single Prominent Google Sign-In CTA */}
                    <Pressable
                      onPress={() => void handleGoogleLogin()}
                      disabled={authLoading}
                    >
                      <LinearGradient
                        colors={theme.buttonGradient}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.gmailUpgradeBtn}
                      >
                        {authLoading ? (
                          <ActivityIndicator
                            size="small"
                            color={theme.onPrimary}
                          />
                        ) : (
                          <>
                            <Cloud size={15} color={theme.onPrimary} />
                            <Text
                              style={[
                                styles.authPrimaryText,
                                { color: theme.onPrimary },
                              ]}
                            >
                              Đăng nhập Gmail để bật đồng bộ Cloud
                            </Text>
                          </>
                        )}
                      </LinearGradient>
                    </Pressable>
                  </View>
                )}
              </View>

              {/* 3. Theme Color Selector */}
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <View style={styles.sectionTitleRow}>
                    <Palette size={14} color={theme.primaryContainer} />
                    <Text
                      style={[styles.sectionLabel, { color: theme.onSurface }]}
                    >
                      Màu chủ đề • Hy vọng & Nỗ lực
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.tagPill,
                      { backgroundColor: theme.primaryFixed },
                    ]}
                  >
                    <Text
                      style={[styles.tagPillText, { color: theme.primary }]}
                    >
                      {theme.shortTag}
                    </Text>
                  </View>
                </View>

                <View style={styles.themeGrid}>
                  {THEME_LIST.map((item) => {
                    const isSelected = item.id === themeId;
                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => setThemeId(item.id)}
                        style={[
                          styles.themeCard,
                          {
                            backgroundColor: isSelected
                              ? item.surfaceContainerLow
                              : theme.surfaceContainerLowest,
                            borderColor: isSelected
                              ? item.primaryContainer
                              : theme.outlineVariant,
                            borderWidth: isSelected ? 2 : 1,
                          },
                        ]}
                      >
                        {isSelected && (
                          <View
                            style={[
                              styles.checkBadge,
                              { backgroundColor: item.primaryContainer },
                            ]}
                          >
                            <Check
                              size={10}
                              color={item.onPrimary}
                              strokeWidth={3}
                            />
                          </View>
                        )}
                        <View
                          style={[
                            styles.swatchCircle,
                            {
                              backgroundColor: item.primaryContainer,
                              borderColor: item.primaryFixed,
                            },
                          ]}
                        >
                          <ThemeIcon id={item.id} color={item.onPrimary} />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.themeName,
                              {
                                color: isSelected
                                  ? item.onSurface
                                  : theme.onSurface,
                              },
                            ]}
                          >
                            {item.shortTag}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.themeHex,
                              {
                                color: isSelected
                                  ? item.primary
                                  : theme.onSurfaceVariant,
                              },
                            ]}
                          >
                            {item.name}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* 4. System Preferences List */}
              <View style={styles.section}>
                <Text
                  style={[
                    styles.sectionLabel,
                    { color: theme.onSurface, marginBottom: 8 },
                  ]}
                >
                  Tùy chỉnh lịch & sao lưu
                </Text>

                <View
                  style={[
                    styles.prefBox,
                    {
                      backgroundColor: theme.surfaceContainerLowest,
                      borderColor: theme.outlineVariant,
                    },
                  ]}
                >
                  {/* Row 1: Reminder toggle */}
                  <View
                    style={[
                      styles.prefRow,
                      { borderBottomColor: theme.surfaceContainer },
                    ]}
                  >
                    <View
                      style={[
                        styles.prefIconBox,
                        { backgroundColor: theme.secondaryFixed },
                      ]}
                    >
                      <Bell size={16} color={theme.secondary} />
                    </View>
                    <View style={styles.prefTextCol}>
                      <Text
                        style={[styles.prefTitle, { color: theme.onSurface }]}
                      >
                        Nhắc nhở trước giờ làm 3 tiếng
                      </Text>
                      <Text
                        style={[
                          styles.prefSub,
                          {
                            color: reminderEnabled
                              ? theme.statusPaid
                              : theme.onSurfaceVariant,
                          },
                        ]}
                      >
                        {reminderEnabled
                          ? `Đang bật (${upcomingReminderCount} ca sắp tới)`
                          : 'Đã tắt thông báo'}
                      </Text>
                    </View>
                    <Switch
                      value={reminderEnabled}
                      onValueChange={handleToggleReminder}
                      trackColor={{
                        false: theme.surfaceContainerHigh,
                        true: theme.primaryContainer,
                      }}
                      thumbColor={theme.onPrimary}
                    />
                  </View>

                  {/* Row 2: Ambient Motion Effects toggle */}
                  <View
                    style={[
                      styles.prefRow,
                      { borderBottomColor: theme.surfaceContainer },
                    ]}
                  >
                    <View
                      style={[
                        styles.prefIconBox,
                        { backgroundColor: theme.primaryFixed },
                      ]}
                    >
                      <Sparkles size={16} color={theme.primary} />
                    </View>
                    <View style={styles.prefTextCol}>
                      <Text
                        style={[styles.prefTitle, { color: theme.onSurface }]}
                      >
                        Hiệu ứng nền chuyển động
                      </Text>
                      <Text
                        style={[
                          styles.prefSub,
                          {
                            color: ambientEffectsEnabled
                              ? theme.primary
                              : theme.onSurfaceVariant,
                          },
                        ]}
                      >
                        {ambientEffectsEnabled
                          ? 'Đang bật (Ánh bình minh & hạt sáng)'
                          : 'Đã tắt hiệu ứng nền'}
                      </Text>
                    </View>
                    <Switch
                      value={ambientEffectsEnabled}
                      onValueChange={(val) => {
                        setAmbientEffectsEnabled(val);
                        showNotification({
                          type: 'info',
                          title: val
                            ? 'Đã bật hiệu ứng nền chuyển động'
                            : 'Đã tắt hiệu ứng nền chuyển động',
                          durationMs: 2200,
                        });
                      }}
                      trackColor={{
                        false: theme.surfaceContainerHigh,
                        true: theme.primaryContainer,
                      }}
                      thumbColor={theme.onPrimary}
                    />
                  </View>

                  {/* Row 3: Export Local Backup (CSV & JSON) */}
                  <Pressable
                    onPress={handleExportBackup}
                    onLongPress={handleExportJsonBackup}
                    style={[styles.prefRow, { borderBottomWidth: 0 }]}
                  >
                    <View
                      style={[
                        styles.prefIconBox,
                        { backgroundColor: theme.tertiaryFixed },
                      ]}
                    >
                      <CloudDownload size={16} color={theme.tertiary} />
                    </View>
                    <View style={styles.prefTextCol}>
                      <Text
                        style={[styles.prefTitle, { color: theme.onSurface }]}
                      >
                        Xuất dữ liệu sao lưu (CSV / JSON)
                      </Text>
                      <Text
                        style={[
                          styles.prefSub,
                          { color: theme.onSurfaceVariant },
                        ]}
                      >
                        Chạm xuất CSV Excel • Giữ lâu xuất JSON ({jobs.length} việc)
                      </Text>
                    </View>
                    <ChevronRight size={15} color={theme.outline} />
                  </Pressable>
                </View>
              </View>

              {/* Footer */}
              <View
                style={[
                  styles.footer,
                  { borderTopColor: theme.surfaceContainerHigh },
                ]}
              >
                <Text style={[styles.versionText, { color: theme.outline }]}>
                  Phiên bản v1.3.0 (Local-First)
                </Text>
                <Pressable onPress={closeSettings}>
                  <LinearGradient
                    colors={theme.buttonGradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.doneBtn}
                  >
                    <Check size={14} color={theme.onPrimary} strokeWidth={2.8} />
                    <Text
                      style={[styles.doneBtnText, { color: theme.onPrimary }]}
                    >
                      Đã hiểu & Đóng
                    </Text>
                  </LinearGradient>
                </Pressable>
              </View>
            </ScrollView>
          </BlurView>
        </Animated.View>
        <ToastBannerOverlay />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  dialogShadow: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '94%',
    borderRadius: 28,
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.22,
    shadowRadius: 36,
    elevation: 18,
  },
  dialogGlass: {
    borderRadius: 28,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  notch: {
    width: 44,
    height: 4.5,
    borderRadius: 999,
    alignSelf: 'center',
    marginBottom: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  headerIconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16.5,
    fontWeight: '700',
  },
  headerSubtitle: {
    fontSize: 11.5,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountCard: {
    borderRadius: 16,
    padding: 11,
    borderWidth: 1,
    marginBottom: 10,
  },
  accountTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  accountLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  onlineDot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 13,
    height: 13,
    borderRadius: 7,
    borderWidth: 2,
  },
  accountInfo: {
    flex: 1,
    gap: 2,
  },
  accountName: {
    fontSize: 15,
    fontWeight: '700',
  },
  accountEmail: {
    fontSize: 12,
  },
  cloudRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  cloudDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  cloudStatus: {
    fontSize: 11,
    fontWeight: '700',
  },
  e2eeBadgeText: {
    fontSize: 10.5,
    fontWeight: '600',
    marginTop: 2,
  },
  syncActionsRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  lastSyncText: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  syncBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  syncNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
  },
  syncNowText: {
    fontSize: 11,
    fontWeight: '700',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
  },
  logoutText: {
    fontSize: 11,
    fontWeight: '700',
  },
  signedOutBox: {
    gap: 8,
  },
  localStatusBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  localStatusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  gmailUpgradeBtn: {
    height: 40,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  signedOutSub: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  authInput: {
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 13,
  },
  authError: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  authBtnsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  authPrimaryBtn: {
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  authPrimaryText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  googleBtn: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  switchAuthText: {
    fontSize: 11.5,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 2,
  },
  section: {
    marginBottom: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 7,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  tagPill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  tagPillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  themeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 7,
  },
  themeCard: {
    width: '48.8%',
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    position: 'relative',
  },
  checkBadge: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 15,
    height: 15,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeName: {
    fontSize: 12,
    fontWeight: '700',
  },
  themeHex: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 1,
  },
  prefBox: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 11,
    gap: 9,
    borderBottomWidth: 1,
  },
  prefIconBox: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prefTextCol: {
    flex: 1,
  },
  prefTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  prefSub: {
    fontSize: 10.5,
    marginTop: 1,
  },
  prefRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  countBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  countBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  footer: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  versionText: {
    fontSize: 11,
  },
  doneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 11,
  },
  doneBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
