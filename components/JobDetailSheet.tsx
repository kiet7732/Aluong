import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  Vibration,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Calculator,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Image as ImageIcon,
  ImageOff,
  ImagePlus,
  Mail,
  MessageSquareText,
  Pencil,
  Plus,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { useNotification } from '../context/NotificationContext';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { useSwipeDownSheet } from '../hooks/useSwipeDownSheet';
import {
  getOptimizedCloudinaryUrl,
  persistLocalImageForOffline,
  prefetchJobImages,
  uploadJobImageWithStatus,
} from '../services/cloudinary';
import { scheduleJobPaymentReminder } from '../services/notifications';
import { Job, SalaryStatus, Shift } from '../types/job';
import {
  formatDateRangeFull,
  formatFullDate,
  formatRelativeDays,
  formatVnd,
  getTodayIso,
  shiftDateIso,
} from '../utils/formatters';
import {
  calculateTotalDays,
  diffInCalendarDays,
  getNextDefaultShift,
  isValidIsoDate,
  recalculateJobTotals,
} from '../utils/jobCalculator';
import {
  formatTimeInput,
  inferShiftNameFromTimeRange,
  isValidShiftTimeRange,
  joinTimeRange,
  splitTimeRange,
} from '../utils/timeFormat';
import { ToastBannerOverlay } from './AppNotification';
import { DatePickerModal } from './DatePickerModal';
import { ShiftTimeRangeInput } from './ShiftTimeRangeInput';
import {
  inferSalaryBasis,
  PaymentStatusSelector,
  SalaryBasis,
  SalaryBasisEditor,
} from './ui';

interface EditDraft {
  jobName: string;
  startDate: string;
  endDate: string;
  shifts: Shift[];
  payPerShift: number;
  packageAmount?: number;
  isPackageSalary: boolean;
  totalDays: number;
  dailyTotal: number;
  grandTotal: number;
  status: SalaryStatus;
  note: string;
  imageUrl?: string;
}

function draftFromJob(job: Job): EditDraft {
  return recalculateJobTotals({
    jobName: job.jobName,
    startDate: job.startDate,
    endDate: job.endDate,
    shifts: job.shifts.map((s) => ({ ...s })),
    payPerShift: job.payPerShift,
    packageAmount: job.packageAmount,
    isPackageSalary: job.isPackageSalary,
    totalDays: job.totalDays,
    dailyTotal: job.dailyTotal,
    grandTotal: job.grandTotal,
    status: job.status,
    note: job.note,
    imageUrl: job.imageUrl,
  });
}

function triggerHaptic(): void {
  if (Platform.OS !== 'web') {
    Vibration.vibrate(18);
  }
}

export function JobDetailSheet() {
  const {
    theme,
    selectedJob,
    closeJobDetail,
    toggleStatus,
    editJob,
    removeJob,
    todayIso,
  } = useApp();
  const { showNotification, showConfirm } = useNotification();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const keyboardHeight = useKeyboardHeight(Boolean(selectedJob));

  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [salaryBasis, setSalaryBasis] = useState<SalaryBasis>('shift');
  const [dailyPayInput, setDailyPayInput] = useState<number>(0);
  const [pendingLocalImageUri, setPendingLocalImageUri] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isImageViewerOpen, setIsImageViewerOpen] = useState(false);
  const [webZoomLevel, setWebZoomLevel] = useState<1 | 2>(1);
  const [imageLoadError, setImageLoadError] = useState(false);
  const [isImageLoading, setIsImageLoading] = useState(false);
  const [datePickerTarget, setDatePickerTarget] = useState<
    'start' | 'end' | null
  >(null);
  const { translateY, panHandlers } = useSwipeDownSheet({
    visible: Boolean(selectedJob),
    onClose: closeJobDetail,
  });

  const selectedJobId = selectedJob?.id ?? null;

  // Reset edit state ONLY when switching to a different job or closing
  useEffect(() => {
    if (selectedJob) {
      const nextDraft = draftFromJob(selectedJob);
      setDraft(nextDraft);
      setSalaryBasis(inferSalaryBasis(nextDraft));
      setDailyPayInput(nextDraft.dailyTotal);
      setPendingLocalImageUri(null);
      setIsEditing(false);
      setIsImageViewerOpen(false);
      setImageLoadError(false);
      setIsImageLoading(Boolean(selectedJob.imageUrl?.trim()));
      if (selectedJob.imageUrl?.trim()) {
        prefetchJobImages([selectedJob.imageUrl], 1200);
      }
    } else {
      setDraft(null);
      setSalaryBasis('shift');
      setDailyPayInput(0);
      setPendingLocalImageUri(null);
      setIsEditing(false);
      setIsImageViewerOpen(false);
      setImageLoadError(false);
      setIsImageLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedJobId]);

  // Keep draft synced with background updates ONLY while in View Mode (never overwrite active edits)
  useEffect(() => {
    if (selectedJob && !isEditing) {
      const nextDraft = draftFromJob(selectedJob);
      setDraft(nextDraft);
      setSalaryBasis(inferSalaryBasis(nextDraft));
      setDailyPayInput(nextDraft.dailyTotal);
    }
  }, [selectedJob, isEditing]);

  if (!selectedJob || !draft) return null;

  const isPaid = selectedJob.status === 'PAID';
  const timingLabel = formatRelativeDays(
    selectedJob.startDate,
    selectedJob.endDate,
    todayIso
  );

  const updateDraft = (
    patch: Partial<EditDraft>,
    overrideBasis?: SalaryBasis,
    overrideDailyPay?: number
  ) => {
    const activeBasis = overrideBasis ?? salaryBasis;
    const activeDaily = overrideDailyPay ?? dailyPayInput;
    setDraft((curr) => {
      if (!curr) return curr;
      const merged = { ...curr, ...patch };
      if (activeBasis === 'day') {
        const nextTotalDays = calculateTotalDays(
          merged.startDate,
          merged.endDate
        );
        return recalculateJobTotals({
          ...merged,
          isPackageSalary: true,
          payPerShift: 0,
          grandTotal: Math.max(0, Math.round(activeDaily)) * nextTotalDays,
        });
      }
      return recalculateJobTotals(merged);
    });
  };

  const handleSelectSalaryBasis = (nextBasis: SalaryBasis) => {
    if (!draft || nextBasis === salaryBasis) return;
    const shiftCount = Math.max(1, draft.shifts.length);
    const totalDays = Math.max(1, draft.totalDays);

    if (nextBasis === 'day') {
      const nextDaily =
        salaryBasis === 'shift' ? draft.payPerShift : draft.dailyTotal;
      setSalaryBasis('day');
      setDailyPayInput(nextDaily);
      updateDraft(
        {
          isPackageSalary: true,
          payPerShift: 0,
          grandTotal: nextDaily * totalDays,
        },
        'day',
        nextDaily
      );
      return;
    }

    if (nextBasis === 'shift') {
      const nextPayPerShift =
        salaryBasis === 'day'
          ? Math.round(dailyPayInput / shiftCount)
          : Math.round(draft.grandTotal / Math.max(1, totalDays * shiftCount));
      setSalaryBasis('shift');
      updateDraft(
        {
          isPackageSalary: false,
          payPerShift: nextPayPerShift,
        },
        'shift'
      );
      return;
    }

    setSalaryBasis('package');
    updateDraft(
      {
        isPackageSalary: true,
        payPerShift: 0,
        grandTotal: draft.grandTotal,
      },
      'package'
    );
  };

  const handleToggleStatus = async () => {
    triggerHaptic();
    const nextIsPaid = selectedJob.status === 'UNPAID';
    await toggleStatus(selectedJob.id);
    showNotification({
      type: nextIsPaid ? 'success' : 'info',
      title: nextIsPaid ? 'Đã xác nhận nhận lương' : 'Đã chuyển lại Chưa nhận',
      message: `${selectedJob.jobName} • ${formatVnd(selectedJob.grandTotal)}`,
    });
  };

  const handlePickEditImage = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showNotification({
          type: 'warning',
          title: 'Chưa có quyền truy cập ảnh',
          message: 'Vui lòng cấp quyền thư viện ảnh trong Cài đặt để chọn ảnh tuyển dụng.',
        });
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.85,
      });
      if (!result.canceled && result.assets[0]?.uri) {
        setPendingLocalImageUri(result.assets[0].uri);
      }
    } catch {
      showNotification({
        type: 'error',
        title: 'Không thể mở thư viện ảnh',
        message: 'Thiết bị hoặc trình duyệt không hỗ trợ chọn ảnh lúc này.',
      });
    }
  };

  const handleSaveEdits = async () => {
    // Strict required fields ONLY: Tên job, Ngày, Ca làm (lương/ghi chú/ảnh có thể để trống)
    if (!draft.jobName.trim()) {
      showNotification({
        type: 'warning',
        title: 'Thiếu tên công việc',
        message: 'Vui lòng nhập tên công việc trước khi cập nhật.',
      });
      return;
    }
    if (!isValidIsoDate(draft.startDate) || !isValidIsoDate(draft.endDate)) {
      showNotification({
        type: 'warning',
        title: 'Thiếu ngày làm việc',
        message: 'Vui lòng chọn ngày bắt đầu và ngày kết thúc hợp lệ.',
      });
      return;
    }
    const finalizedShifts = draft.shifts.map((s) => {
      const [st, en] = splitTimeRange(s.timeRange);
      return {
        ...s,
        timeRange: joinTimeRange(
          formatTimeInput(st, true),
          formatTimeInput(en, true)
        ),
      };
    });
    if (
      finalizedShifts.length === 0 ||
      finalizedShifts.some((s) => !isValidShiftTimeRange(s.timeRange))
    ) {
      showNotification({
        type: 'warning',
        title: 'Thiếu giờ ca làm',
        message: 'Vui lòng nhập đầy đủ giờ bắt đầu và kết thúc cho ca làm (VD: 8:00 - 12:30).',
      });
      return;
    }

    setIsUpdating(true);
    try {
      let nextImageUrl = draft.imageUrl;
      if (pendingLocalImageUri) {
        setIsUploadingImage(true);
        try {
          const uploadRes = await uploadJobImageWithStatus(pendingLocalImageUri);
          nextImageUrl = uploadRes.url;
          if (!uploadRes.uploadedToCloud) {
            showNotification({
              type: 'info',
              title:
                uploadRes.reason === 'unauthenticated'
                  ? 'Đã lưu ảnh trên máy'
                  : 'Chưa cấu hình Cloudinary',
              message:
                uploadRes.reason === 'unauthenticated'
                  ? 'Đã lưu ảnh trên máy (Đăng nhập Gmail để sao lưu lên Cloud).'
                  : 'Không thể tải ảnh lên đám mây, ảnh tạm thời được lưu trên máy.',
            });
          }
        } catch (err) {
          nextImageUrl = await persistLocalImageForOffline(pendingLocalImageUri);
          const detail =
            err instanceof Error && err.message.trim()
              ? ` (${err.message.trim().slice(0, 80)})`
              : '';
          showNotification({
            type: 'warning',
            title: 'Lưu ảnh cục bộ',
            message: `Chưa tải được lên Cloudinary, ảnh tạm lưu trên máy và sẽ tự đồng bộ lại${detail}.`,
          });
        } finally {
          setIsUploadingImage(false);
        }
      }

      const normalized = recalculateJobTotals({
        ...draft,
        jobName: draft.jobName.trim(),
        shifts: finalizedShifts,
        note: draft.note.trim(),
        imageUrl: nextImageUrl,
      });
      triggerHaptic();
      await editJob(selectedJob.id, {
        jobName: normalized.jobName,
        startDate: normalized.startDate,
        endDate: normalized.endDate,
        shifts: normalized.shifts,
        payPerShift: normalized.payPerShift,
        isPackageSalary: normalized.isPackageSalary,
        totalDays: normalized.totalDays,
        dailyTotal: normalized.dailyTotal,
        grandTotal: normalized.grandTotal,
        status: normalized.status,
        note: normalized.note,
        imageUrl: normalized.imageUrl,
      });
      setPendingLocalImageUri(null);
      setIsEditing(false);
      showNotification({
        type: 'success',
        title: 'Đã cập nhật công việc',
        message: `${normalized.jobName} • ${formatVnd(normalized.grandTotal)}`,
      });
    } catch (err) {
      showNotification({
        type: 'error',
        title: 'Lỗi cập nhật',
        message:
          err instanceof Error ? err.message : 'Không thể cập nhật công việc.',
      });
    } finally {
      setIsUpdating(false);
      setIsUploadingImage(false);
    }
  };

  const handleDelete = () => {
    const jobName = selectedJob.jobName;
    const jobId = selectedJob.id;
    showConfirm({
      title: 'Xóa công việc này?',
      message: `Bạn có chắc muốn xóa "${jobName}" khỏi lịch và thống kê lương?`,
      confirmText: 'Xóa công việc',
      cancelText: 'Giữ lại',
      destructive: true,
      onConfirm: async () => {
        triggerHaptic();
        await removeJob(jobId);
        showNotification({
          type: 'info',
          title: 'Đã xóa công việc',
          message: `Đã xóa "${jobName}" khỏi danh sách.`,
        });
      },
    });
  };

  const handleAddShift = () => {
    updateDraft({ shifts: [...draft.shifts, getNextDefaultShift(draft.shifts)] });
  };

  const handleRemoveShift = (index: number) => {
    if (draft.shifts.length <= 1) return;
    updateDraft({ shifts: draft.shifts.filter((_, i) => i !== index) });
  };

  const handleUpdateShiftTime = (index: number, timeRange: string) => {
    const inferredShift = inferShiftNameFromTimeRange(timeRange);
    const nextShifts = draft.shifts.map((s, i) =>
      i === index
        ? {
            ...s,
            timeRange,
            ...(inferredShift ? { shiftName: inferredShift } : {}),
          }
        : s
    );
    updateDraft({ shifts: nextShifts });
  };

  const shiftIsoDateBy = shiftDateIso;

  const handleCycleShiftName = (index: number) => {
    const order: ('Ca Sáng' | 'Ca Chiều' | 'Ca Tối')[] = [
      'Ca Sáng',
      'Ca Chiều',
      'Ca Tối',
    ];
    const nextShifts = draft.shifts.map((s, i) => {
      if (i !== index) return s;
      const nextName = order[(order.indexOf(s.shiftName) + 1) % order.length];
      return { ...s, shiftName: nextName };
    });
    updateDraft({ shifts: nextShifts });
  };

  const handleQuickAttachImage = async () => {
    if (isUploadingImage) return;
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showNotification({
          type: 'warning',
          title: 'Chưa có quyền truy cập ảnh',
          message: 'Vui lòng cấp quyền thư viện ảnh trong Cài đặt thiết bị.',
        });
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.85,
      });
      if (result.canceled || !result.assets[0]?.uri) return;

      setIsUploadingImage(true);
      try {
        const uploadRes = await uploadJobImageWithStatus(result.assets[0].uri);
        await editJob(selectedJob.id, { imageUrl: uploadRes.url });
        setImageLoadError(false);
        showNotification({
          type: 'success',
          title: 'Đã cập nhật hình ảnh',
          message: uploadRes.uploadedToCloud
            ? 'Ảnh đã được lưu lên Cloud.'
            : 'Ảnh đã được lưu trên thiết bị.',
        });
      } catch (err) {
        const safeLocalUri = await persistLocalImageForOffline(result.assets[0].uri);
        await editJob(selectedJob.id, { imageUrl: safeLocalUri });
        setImageLoadError(false);
        const detail =
          err instanceof Error && err.message.trim()
            ? ` (${err.message.trim().slice(0, 80)})`
            : '';
        showNotification({
          type: 'warning',
          title: 'Đã lưu ảnh cục bộ',
          message: `Chưa tải được lên Cloudinary, ảnh tạm lưu trên máy${detail}.`,
        });
      } finally {
        setIsUploadingImage(false);
      }
    } catch {
      showNotification({
        type: 'error',
        title: 'Không thể chọn ảnh',
        message: 'Vui lòng thử lại sau.',
      });
    }
  };

  const handleSendReminder = async () => {
    const amountLabel = formatVnd(selectedJob.grandTotal);
    const outcome = await scheduleJobPaymentReminder(
      selectedJob.jobName,
      amountLabel
    );
    if (outcome === 'denied') {
      showNotification({
        type: 'warning',
        title: 'Chưa cấp quyền Thông báo',
        message: 'Vui lòng bật quyền Thông báo trong Cài đặt để nhận nhắc nhở.',
      });
      return;
    }
    showNotification({
      type: 'success',
      title: 'Đã hẹn nhắc nhở thanh toán',
      message:
        outcome === 'scheduled'
          ? `Sẽ báo sau 2 giờ cho "${selectedJob.jobName}" (${amountLabel}).`
          : `"${selectedJob.jobName}" (${amountLabel})`,
    });
  };

  const formattedDateDisplay =
    selectedJob.startDate === selectedJob.endDate
      ? formatFullDate(selectedJob.startDate)
      : `${formatDateRangeFull(selectedJob.startDate, selectedJob.endDate)} (${selectedJob.totalDays} ngày)`;

  const salaryBreakdownText = selectedJob.isPackageSalary
    ? selectedJob.totalDays === 1 && selectedJob.shifts.length > 1
      ? `${formatVnd(selectedJob.grandTotal)}/ngày (gồm ${selectedJob.shifts.length} ca)`
      : selectedJob.totalDays > 1 &&
          selectedJob.dailyTotal * selectedJob.totalDays ===
            selectedJob.grandTotal
        ? `${formatVnd(selectedJob.dailyTotal)}/ngày × ${selectedJob.totalDays} ngày`
        : `Trọn gói (${selectedJob.totalDays} ngày)`
    : `${formatVnd(selectedJob.payPerShift)}/ca × ${selectedJob.shifts.length} ca × ${selectedJob.totalDays} ngày`;

  return (
    <Modal
      visible={Boolean(selectedJob)}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={closeJobDetail}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[
          styles.overlay,
          theme.isDark && { backgroundColor: 'rgba(2, 6, 15, 0.74)' },
          Platform.OS === 'android' && keyboardHeight > 0
            ? { paddingBottom: keyboardHeight }
            : null,
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={closeJobDetail} />

        <Animated.View
          style={[
            styles.sheet,
            {
              maxHeight:
                Platform.OS === 'android' && keyboardHeight > 0
                  ? Math.max(
                      260,
                      Math.round(windowHeight - keyboardHeight - insets.top - 16)
                    )
                  : Math.round(windowHeight * 0.9),
              backgroundColor: theme.surfaceContainerLowest,
              borderTopWidth: theme.isDark ? 1.5 : 0,
              borderLeftWidth: theme.isDark ? 1 : 0,
              borderRightWidth: theme.isDark ? 1 : 0,
              borderColor: theme.isDark ? theme.glassBorder : 'transparent',
              transform: [{ translateY }],
            },
          ]}
        >
          {/* Swipe-Down Drag Handle Zone */}
          <View
            {...panHandlers}
            style={[styles.handleWrap, { paddingVertical: 14 }]}
          >
            <View
              style={[
                styles.handle,
                { backgroundColor: theme.outlineVariant },
              ]}
            />
          </View>

          {/* 1. Top Modal Bar */}
          <View
            style={[
              styles.topBar,
              { borderBottomColor: theme.surfaceContainer },
            ]}
          >
            <Pressable
              accessibilityLabel="Đóng"
              onPress={closeJobDetail}
              style={[
                styles.closeBtn,
                { backgroundColor: theme.surfaceContainer },
              ]}
            >
              <X size={18} color={theme.onSurfaceVariant} strokeWidth={2.3} />
            </Pressable>

            <View style={styles.topActions}>
              {!isEditing && (
                <Pressable
                  onPress={() => {
                    const nextDraft = draftFromJob(selectedJob);
                    setDraft(nextDraft);
                    setSalaryBasis(inferSalaryBasis(nextDraft));
                    setDailyPayInput(nextDraft.dailyTotal);
                    setIsEditing(true);
                  }}
                  style={[
                    styles.pillBtn,
                    {
                      backgroundColor: theme.surfaceContainerLow,
                      borderColor: theme.primaryFixed,
                    },
                  ]}
                >
                  <Pencil size={14} color={theme.primary} />
                  <Text style={[styles.pillBtnText, { color: theme.primary }]}>
                    Sửa
                  </Text>
                </Pressable>
              )}

              <Pressable
                onPress={handleDelete}
                style={[
                  styles.pillBtn,
                  {
                    backgroundColor: theme.dangerBg,
                    borderColor: theme.dangerBg,
                  },
                ]}
              >
                <Trash2 size={14} color={theme.danger} />
                <Text style={[styles.pillBtnText, { color: theme.danger }]}>
                  Xóa
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Content */}
          <ScrollView
            contentContainerStyle={[
              styles.content,
              {
                paddingBottom: isEditing
                  ? 24
                  : Math.max(24, insets.bottom + 18),
              },
            ]}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            showsVerticalScrollIndicator={false}
          >
            {isEditing ? (
              /* ==================== EDIT MODE (ALL 6 FIELDS) ==================== */
              <View style={styles.editContainer}>
                <Text style={[styles.editHeading, { color: theme.onSurface }]}>
                  Chỉnh sửa công việc
                </Text>

                {/* Field 1: Job Name */}
                <View style={styles.editField}>
                  <Text style={[styles.editLabel, { color: theme.outline }]}>
                    TÊN CÔNG VIỆC
                  </Text>
                  <TextInput
                    value={draft.jobName}
                    onChangeText={(text) => updateDraft({ jobName: text })}
                    placeholder="Nhập tên công việc..."
                    placeholderTextColor={theme.outline}
                    style={[
                      styles.editInput,
                      {
                        color: theme.onSurface,
                        backgroundColor: theme.surfaceContainerLow,
                        borderColor: theme.outlineVariant,
                      },
                    ]}
                  />
                </View>

                {/* Field 2: Date Range */}
                <View style={styles.editField}>
                  <View style={styles.editLabelRow}>
                    <Text style={[styles.editLabel, { color: theme.outline }]}>
                      NGÀY LÀM VIỆC
                    </Text>
                    <View
                      style={[
                        styles.daysChip,
                        { backgroundColor: theme.primaryFixed },
                      ]}
                    >
                      <Text
                        style={[styles.daysChipText, { color: theme.primary }]}
                      >
                        {draft.totalDays} ngày
                      </Text>
                    </View>
                  </View>

                  <View style={styles.dateInputsRow}>
                    <Pressable
                      onPress={() => setDatePickerTarget('start')}
                      style={[
                        styles.dateCardBtn,
                        {
                          backgroundColor: theme.surfaceContainerLow,
                          borderColor: theme.outlineVariant,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.dateMicroLabel, { color: theme.outline }]}
                      >
                        Bắt đầu
                      </Text>
                      <View style={styles.dateCardValRow}>
                        <CalendarDays size={13} color={theme.primary} />
                        <Text
                          style={[
                            styles.dateCardVal,
                            {
                              color: isValidIsoDate(draft.startDate)
                                ? theme.onSurface
                                : theme.outline,
                            },
                          ]}
                        >
                          {isValidIsoDate(draft.startDate)
                            ? formatFullDate(draft.startDate)
                            : 'Chọn ngày'}
                        </Text>
                      </View>
                    </Pressable>
                    <Text style={{ color: theme.outline, fontWeight: '700' }}>
                      →
                    </Text>
                    <Pressable
                      onPress={() => setDatePickerTarget('end')}
                      style={[
                        styles.dateCardBtn,
                        {
                          backgroundColor: theme.surfaceContainerLow,
                          borderColor: theme.outlineVariant,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.dateMicroLabel, { color: theme.outline }]}
                      >
                        Kết thúc
                      </Text>
                      <View style={styles.dateCardValRow}>
                        <CalendarDays size={13} color={theme.primary} />
                        <Text
                          style={[
                            styles.dateCardVal,
                            {
                              color: isValidIsoDate(draft.endDate)
                                ? theme.onSurface
                                : theme.outline,
                            },
                          ]}
                        >
                          {isValidIsoDate(draft.endDate)
                            ? formatFullDate(draft.endDate)
                            : 'Chọn ngày'}
                        </Text>
                      </View>
                    </Pressable>
                  </View>

                  <View
                    style={{
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      gap: 6,
                      marginTop: 2,
                    }}
                  >
                    {(() => {
                      const today = getTodayIso();
                      const tomorrow = shiftIsoDateBy(today, 1);
                      const isToday =
                        draft.startDate === today && draft.endDate === today;
                      const isTomorrow =
                        draft.startDate === tomorrow &&
                        draft.endDate === tomorrow;
                      return [
                        {
                          label: 'Hôm nay',
                          active: isToday,
                          onPress: () =>
                            updateDraft({ startDate: today, endDate: today }),
                        },
                        {
                          label: 'Ngày mai',
                          active: isTomorrow,
                          onPress: () =>
                            updateDraft({
                              startDate: tomorrow,
                              endDate: tomorrow,
                            }),
                        },
                        {
                          label: '+1 ngày',
                          active: false,
                          onPress: () =>
                            updateDraft({
                              endDate: shiftIsoDateBy(draft.endDate, 1),
                            }),
                        },
                      ].map((btn) => (
                        <Pressable
                          key={btn.label}
                          onPress={btn.onPress}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 999,
                            borderWidth: 1,
                            borderColor: btn.active
                              ? theme.primary
                              : theme.outlineVariant,
                            backgroundColor: btn.active
                              ? theme.primaryFixed
                              : theme.surfaceContainerLow,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 11.5,
                              fontWeight: '700',
                              color: btn.active
                                ? theme.primary
                                : btn.label === '+1 ngày'
                                  ? theme.primary
                                  : theme.onSurfaceVariant,
                            }}
                          >
                            {btn.label}
                          </Text>
                        </Pressable>
                      ));
                    })()}
                  </View>
                </View>

                {/* Field 3: Shifts + Time Ranges */}
                <View style={styles.editField}>
                  <View style={styles.editLabelRow}>
                    <Text style={[styles.editLabel, { color: theme.outline }]}>
                      CA & GIỜ LÀM ({draft.shifts.length} CA)
                    </Text>
                    <Pressable
                      onPress={handleAddShift}
                      style={[
                        styles.addShiftChip,
                        { backgroundColor: theme.primaryFixed },
                      ]}
                    >
                      <Plus size={12} color={theme.primary} />
                      <Text
                        style={[
                          styles.addShiftChipText,
                          { color: theme.primary },
                        ]}
                      >
                        Thêm ca
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.editShiftsList}>
                    {draft.shifts.map((shift, idx) => (
                      <View
                        key={`${shift.shiftName}-${idx}`}
                        style={[
                          styles.editShiftRow,
                          {
                            backgroundColor: theme.surfaceContainerLow,
                            borderColor: theme.outlineVariant,
                          },
                        ]}
                      >
                        <Pressable
                          onPress={() => handleCycleShiftName(idx)}
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 5,
                            borderRadius: 8,
                            backgroundColor:
                              shift.shiftName === 'Ca Sáng'
                                ? theme.statusUnpaidBg
                                : shift.shiftName === 'Ca Chiều'
                                  ? theme.primaryFixed
                                  : theme.secondaryFixed,
                          }}
                        >
                          <Text
                            style={[
                              styles.editShiftName,
                              {
                                color:
                                  shift.shiftName === 'Ca Sáng'
                                    ? theme.statusUnpaid
                                    : shift.shiftName === 'Ca Chiều'
                                      ? theme.primary
                                      : theme.secondary,
                                width: undefined,
                              },
                            ]}
                          >
                            {shift.shiftName}
                          </Text>
                        </Pressable>
                        <ShiftTimeRangeInput
                          value={shift.timeRange}
                          onChange={(nextRange) =>
                            handleUpdateShiftTime(idx, nextRange)
                          }
                        />
                        {draft.shifts.length > 1 && (
                          <Pressable
                            onPress={() => handleRemoveShift(idx)}
                            hitSlop={8}
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: 14,
                              alignItems: 'center',
                              justifyContent: 'center',
                              backgroundColor: theme.dangerBg,
                            }}
                          >
                            <X size={13} color={theme.danger} />
                          </Pressable>
                        )}
                      </View>
                    ))}
                  </View>
                </View>

                {/* Field 4: Shared 3-Mode Salary Basis Editor */}
                <SalaryBasisEditor
                  salaryBasis={salaryBasis}
                  dailyPayInput={dailyPayInput}
                  payPerShift={draft.payPerShift}
                  grandTotal={draft.grandTotal}
                  shiftCount={draft.shifts.length}
                  totalDays={draft.totalDays}
                  onSelectBasis={handleSelectSalaryBasis}
                  onChangeAmount={(num) => {
                    if (salaryBasis === 'day') {
                      setDailyPayInput(num);
                      updateDraft({}, 'day', num);
                    } else if (salaryBasis === 'package') {
                      updateDraft(
                        { isPackageSalary: true, grandTotal: num },
                        'package'
                      );
                    } else {
                      updateDraft(
                        { isPackageSalary: false, payPerShift: num },
                        'shift'
                      );
                    }
                  }}
                />

                {/* Field 5: Shared Side-by-Side Payment Status Selector */}
                <View style={styles.editField}>
                  <Text style={[styles.editLabel, { color: theme.outline }]}>
                    TRẠNG THÁI THANH TOÁN
                  </Text>
                  <PaymentStatusSelector
                    value={draft.status}
                    onChange={(status) => updateDraft({ status })}
                  />
                </View>

                {/* Field 6: Note */}
                <View style={styles.editField}>
                  <Text style={[styles.editLabel, { color: theme.outline }]}>
                    GHI CHÚ
                  </Text>
                  <TextInput
                    multiline
                    numberOfLines={3}
                    value={draft.note}
                    onChangeText={(text) => updateDraft({ note: text })}
                    placeholder="Nhập ghi chú..."
                    placeholderTextColor={theme.outline}
                    style={[
                      styles.editInput,
                      {
                        minHeight: 72,
                        textAlignVertical: 'top',
                        color: theme.onSurface,
                        backgroundColor: theme.surfaceContainerLow,
                        borderColor: theme.outlineVariant,
                      },
                    ]}
                  />
                </View>

                {/* Field 7: Recruitment Image Edit */}
                <View style={styles.editField}>
                  <Text style={[styles.editLabel, { color: theme.outline }]}>
                    ẢNH TUYỂN DỤNG
                  </Text>
                  {pendingLocalImageUri || draft.imageUrl ? (
                    <View style={styles.editImageRow}>
                      <View style={styles.editThumbWrap}>
                        <Image
                          source={{
                            uri: pendingLocalImageUri
                              ? pendingLocalImageUri
                              : getOptimizedCloudinaryUrl(
                                  draft.imageUrl ?? '',
                                  400
                                ),
                          }}
                          style={[
                            styles.editThumb,
                            { backgroundColor: theme.surfaceContainerHigh },
                          ]}
                          contentFit="cover"
                          cachePolicy="memory-disk"
                          transition={180}
                        />
                        <Pressable
                          accessibilityLabel="Xóa ảnh"
                          onPress={() => {
                            setPendingLocalImageUri(null);
                            updateDraft({ imageUrl: undefined });
                          }}
                          style={[
                            styles.editThumbRemove,
                            { backgroundColor: theme.danger },
                          ]}
                        >
                          <X size={12} color={theme.onPrimary} strokeWidth={2.8} />
                        </Pressable>
                      </View>
                      <View style={{ flex: 1, gap: 6 }}>
                        <Text
                          style={[
                            styles.editImageStatus,
                            { color: theme.onSurface },
                          ]}
                        >
                          {pendingLocalImageUri
                            ? 'Ảnh mới (sẽ tải lên khi bấm Cập nhật)'
                            : 'Ảnh tuyển dụng hiện tại'}
                        </Text>
                        <Pressable onPress={() => void handlePickEditImage()}>
                          <Text
                            style={[
                              styles.editImageAction,
                              { color: theme.primary },
                            ]}
                          >
                            Thay đổi ảnh khác
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => void handlePickEditImage()}
                      style={[
                        styles.editAttachBtn,
                        {
                          backgroundColor: theme.surfaceContainerLow,
                          borderColor: theme.outlineVariant,
                        },
                      ]}
                    >
                      <ImagePlus size={16} color={theme.primary} />
                      <Text
                        style={[
                          styles.editAttachBtnText,
                          { color: theme.primary },
                        ]}
                      >
                        Đính kèm ảnh tuyển dụng
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            ) : (
              /* ==================== VIEW MODE ==================== */
              <>
                {/* 2. Title & Prominent Interactive Salary Status Toggle */}
                <View style={styles.titleSection}>
                  <View style={styles.metaLine}>
                    <View
                      style={[
                        styles.catBadge,
                        { backgroundColor: theme.primaryFixed },
                      ]}
                    >
                      <Text
                        style={[styles.catBadgeText, { color: theme.primary }]}
                      >
                        {selectedJob.isPackageSalary ? 'Trọn gói' : 'Theo ca'}
                      </Text>
                    </View>
                    <Text
                      style={[styles.timingText, { color: theme.outline }]}
                    >
                      {timingLabel}
                    </Text>
                  </View>

                  <Text style={[styles.title, { color: theme.onSurface }]}>
                    {selectedJob.jobName}
                  </Text>

                  {/* Prominent 1-Tap Interactive Status Toggle */}
                  <Pressable
                    onPress={() => void handleToggleStatus()}
                    style={({ pressed }) => [
                      styles.statusCard,
                      {
                        backgroundColor: isPaid
                          ? theme.statusPaidBg
                          : theme.statusUnpaidBg,
                        borderColor: isPaid
                          ? theme.statusPaid
                          : theme.statusUnpaid,
                      },
                      pressed && { transform: [{ scale: 0.985 }] },
                    ]}
                  >
                    <View style={styles.statusLeft}>
                      <View
                        style={[
                          styles.statusEmojiBox,
                          { backgroundColor: theme.surfaceContainerLowest },
                        ]}
                      >
                        {isPaid ? (
                          <CheckCircle2
                            size={18}
                            color={theme.statusPaid}
                            strokeWidth={2.4}
                          />
                        ) : (
                          <Clock
                            size={18}
                            color={theme.statusUnpaid}
                            strokeWidth={2.4}
                          />
                        )}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            styles.statusCardTitle,
                            {
                              color: isPaid
                                ? theme.statusPaid
                                : theme.statusUnpaid,
                            },
                          ]}
                        >
                          {isPaid
                            ? 'Đã nhận lương'
                            : 'Chưa nhận lương • Chạm để xác nhận đã nhận'}
                        </Text>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.toggleTrack,
                        {
                          backgroundColor: isPaid
                            ? theme.statusPaid
                            : theme.outlineVariant,
                          alignItems: isPaid ? 'flex-end' : 'flex-start',
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.toggleThumb,
                          { backgroundColor: theme.surfaceContainerLowest },
                        ]}
                      />
                    </View>
                  </Pressable>
                </View>

                {/* 3. 6-Field Clean Summary Card */}
                <View
                  style={[
                    styles.infoCard,
                    {
                      backgroundColor: theme.surfaceContainerLow,
                      borderColor: theme.primaryFixed,
                    },
                  ]}
                >
                  {/* Row 1: Thời gian */}
                  <View
                    style={[
                      styles.infoRow,
                      { borderBottomColor: theme.surfaceContainerHigh },
                    ]}
                  >
                    <View style={styles.infoLabelGroup}>
                      <View
                        style={[
                          styles.infoIconBox,
                          { backgroundColor: theme.primaryFixed },
                        ]}
                      >
                        <CalendarDays size={15} color={theme.primary} />
                      </View>
                      <Text
                        style={[
                          styles.infoLabel,
                          { color: theme.onSurfaceVariant },
                        ]}
                      >
                        Thời gian
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.infoValue,
                        { color: theme.onSurface, flex: 1, textAlign: 'right' },
                      ]}
                    >
                      {formattedDateDisplay}
                    </Text>
                  </View>

                  {/* Row 2: Ca & Giờ làm */}
                  <View
                    style={[
                      styles.infoRow,
                      { borderBottomColor: theme.surfaceContainerHigh },
                    ]}
                  >
                    <View style={styles.infoLabelGroup}>
                      <View
                        style={[
                          styles.infoIconBox,
                          { backgroundColor: theme.secondaryFixed },
                        ]}
                      >
                        <Clock size={15} color={theme.secondary} />
                      </View>
                      <Text
                        style={[
                          styles.infoLabel,
                          { color: theme.onSurfaceVariant },
                        ]}
                      >
                        Ca & Giờ làm
                      </Text>
                    </View>
                    <View style={styles.shiftsList}>
                      {selectedJob.shifts.map((s, idx) => (
                        <View
                          key={`${s.shiftName}-${idx}`}
                          style={[
                            styles.shiftPill,
                            { backgroundColor: theme.surfaceContainerLowest },
                          ]}
                        >
                          <Text
                            style={[
                              styles.shiftPillText,
                              { color: theme.onSurface },
                            ]}
                          >
                            {s.shiftName} ({s.timeRange})
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>

                  {/* Row 3: Chi tiết tính lương */}
                  <View
                    style={[
                      styles.infoRow,
                      { borderBottomColor: theme.surfaceContainerHigh },
                    ]}
                  >
                    <View style={styles.infoLabelGroup}>
                      <View
                        style={[
                          styles.infoIconBox,
                          { backgroundColor: theme.primaryFixed },
                        ]}
                      >
                        <Calculator size={15} color={theme.primary} />
                      </View>
                      <Text
                        style={[
                          styles.infoLabel,
                          { color: theme.onSurfaceVariant },
                        ]}
                      >
                        Chi tiết tính lương
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.infoValue,
                        {
                          color: theme.onSurfaceVariant,
                          textAlign: 'right',
                          flex: 1,
                        },
                      ]}
                    >
                      {salaryBreakdownText}
                    </Text>
                  </View>

                  {/* Row 4: Tổng lương */}
                  <View
                    style={[
                      styles.infoRow,
                      { borderBottomWidth: 0, paddingBottom: 0 },
                    ]}
                  >
                    <View style={styles.infoLabelGroup}>
                      <View
                        style={[
                          styles.infoIconBox,
                          { backgroundColor: theme.primaryFixed },
                        ]}
                      >
                        <Coins size={15} color={theme.primaryContainer} />
                      </View>
                      <Text
                        style={[
                          styles.totalLabel,
                          { color: theme.onSurface },
                        ]}
                      >
                        TỔNG LƯƠNG
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.totalAmount,
                        { color: theme.primaryContainer },
                      ]}
                    >
                      {formatVnd(selectedJob.grandTotal)}
                    </Text>
                  </View>
                </View>

                {/* 4. Note Section */}
                <View style={styles.noteSection}>
                  <View style={styles.noteHeader}>
                    <MessageSquareText size={14} color={theme.outline} />
                    <Text
                      style={[
                        styles.noteLabel,
                        { color: theme.onSurfaceVariant },
                      ]}
                    >
                      GHI CHÚ
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.noteBox,
                      {
                        backgroundColor: theme.surfaceContainerLow,
                        borderColor: theme.surfaceContainerHigh,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.noteText,
                        {
                          color: selectedJob.note
                            ? theme.onSurfaceVariant
                            : theme.outline,
                          fontStyle: selectedJob.note ? 'normal' : 'italic',
                        },
                      ]}
                    >
                      {selectedJob.note || 'Không có ghi chú'}
                    </Text>
                  </View>
                </View>

                {/* 5. Dedicated Recruitment Image Card (Always visible in View Mode) */}
                <View style={styles.noteSection}>
                  <View
                    style={[
                      styles.noteHeader,
                      { justifyContent: 'space-between' },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <ImageIcon size={14} color={theme.outline} />
                      <Text
                        style={[
                          styles.noteLabel,
                          { color: theme.onSurfaceVariant },
                        ]}
                      >
                        HÌNH ẢNH CÔNG VIỆC
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => void handleQuickAttachImage()}
                      disabled={isUploadingImage}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '700',
                          color: theme.primary,
                        }}
                      >
                        {isUploadingImage
                          ? 'Đang tải...'
                          : selectedJob.imageUrl?.trim()
                            ? 'Đổi ảnh'
                            : '+ Thêm ảnh'}
                      </Text>
                    </Pressable>
                  </View>

                  {Boolean(selectedJob.imageUrl?.trim()) ? (
                    imageLoadError ? (
                      <Pressable
                        onPress={() => {
                          setImageLoadError(false);
                          setIsImageLoading(true);
                        }}
                        style={[
                          styles.imageErrorFallback,
                          {
                            backgroundColor: theme.surfaceContainerLow,
                            borderColor: theme.outlineVariant,
                          },
                        ]}
                      >
                        <ImageOff size={22} color={theme.outline} />
                        <Text
                          style={[
                            styles.imageErrorText,
                            { color: theme.onSurfaceVariant },
                          ]}
                        >
                          Không tải được ảnh • Chạm để thử lại
                        </Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        accessibilityLabel="Xem ảnh tuyển dụng toàn màn hình"
                        onPress={() => {
                          triggerHaptic();
                          setWebZoomLevel(1);
                          setIsImageViewerOpen(true);
                        }}
                        style={({ pressed }) => [
                          styles.recruitmentImageCard,
                          {
                            backgroundColor: theme.surfaceContainerHigh,
                            borderColor: theme.primaryFixed,
                          },
                          pressed && { opacity: 0.9 },
                        ]}
                      >
                        <Image
                          source={{
                            uri: getOptimizedCloudinaryUrl(
                              selectedJob.imageUrl,
                              800
                            ),
                          }}
                          style={styles.recruitmentImage}
                          contentFit="cover"
                          cachePolicy="memory-disk"
                          priority="high"
                          transition={110}
                          onLoad={() => setIsImageLoading(false)}
                          onError={() => {
                            setIsImageLoading(false);
                            setImageLoadError(true);
                          }}
                        />
                        {isImageLoading && (
                          <View
                            pointerEvents="none"
                            style={{
                              position: 'absolute',
                              top: 0,
                              right: 0,
                              bottom: 0,
                              left: 0,
                              alignItems: 'center',
                              justifyContent: 'center',
                              backgroundColor: theme.surfaceContainerHigh,
                            }}
                          >
                            <ActivityIndicator
                              size="small"
                              color={theme.primary}
                            />
                          </View>
                        )}
                        <BlurView
                          intensity={Platform.OS === 'ios' ? 50 : 80}
                          tint="dark"
                          style={styles.imageBadgeOverlay}
                        >
                          <ZoomIn size={13} color="#FFFFFF" />
                          <Text style={styles.imageBadgeText}>
                            Chạm để phóng to
                          </Text>
                        </BlurView>
                      </Pressable>
                    )
                  ) : (
                    <Pressable
                      onPress={() => void handleQuickAttachImage()}
                      disabled={isUploadingImage}
                      style={({ pressed }) => [
                        styles.editAttachBtn,
                        {
                          backgroundColor: theme.surfaceContainerLow,
                          borderColor: theme.outlineVariant,
                          paddingVertical: 18,
                        },
                        pressed && { opacity: 0.85 },
                      ]}
                    >
                      {isUploadingImage ? (
                        <ActivityIndicator size="small" color={theme.primary} />
                      ) : (
                        <ImagePlus size={18} color={theme.primary} />
                      )}
                      <Text
                        style={[
                          styles.editAttachBtnText,
                          { color: theme.primary },
                        ]}
                      >
                        Chưa có ảnh • Chạm để thêm ảnh tuyển dụng / bảng lương
                      </Text>
                    </Pressable>
                  )}
                </View>

                {/* Quick Action Footer */}
                <View style={styles.footerRow}>
                  <Pressable
                    onPress={handleSendReminder}
                    style={[
                      styles.secondaryFooterBtn,
                      {
                        backgroundColor: theme.surfaceContainerLow,
                        borderColor: theme.primaryFixed,
                      },
                    ]}
                  >
                    <Mail size={15} color={theme.primary} />
                    <Text
                      style={[styles.footerBtnText, { color: theme.primary }]}
                    >
                      Gửi nhắc nhở
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => setIsEditing(true)}
                    style={[
                      styles.primaryFooterBtn,
                      {
                        backgroundColor: theme.primaryContainer,
                      },
                    ]}
                  >
                    <Pencil
                      size={15}
                      color={theme.onPrimary}
                      strokeWidth={2.4}
                    />
                    <Text
                      style={[
                        styles.footerBtnText,
                        { color: theme.onPrimary },
                      ]}
                    >
                      Chỉnh sửa lịch
                    </Text>
                  </Pressable>
                </View>
              </>
            )}
          </ScrollView>

          {/* Sticky Edit Action Footer (always reachable without scrolling) */}
          {isEditing && (
            <View
              style={[
                styles.stickyEditFooter,
                {
                  backgroundColor: theme.surfaceContainerLowest,
                  borderTopColor: theme.outlineVariant,
                  paddingBottom:
                    keyboardHeight > 0 ? 10 : Math.max(14, insets.bottom + 8),
                },
              ]}
            >
              <Pressable
                onPress={() => {
                  setDraft(draftFromJob(selectedJob));
                  setPendingLocalImageUri(null);
                  setIsEditing(false);
                }}
                disabled={isUpdating}
                style={[
                  styles.secondaryFooterBtn,
                  {
                    backgroundColor: theme.surfaceContainerLow,
                    borderColor: theme.outlineVariant,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.footerBtnText,
                    { color: theme.onSurfaceVariant },
                  ]}
                >
                  Hủy
                </Text>
              </Pressable>

              <Pressable
                onPress={() => void handleSaveEdits()}
                disabled={isUpdating}
                style={{ flex: 1 }}
              >
                <LinearGradient
                  colors={theme.buttonGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.primaryFooterBtn}
                >
                  {isUpdating ? (
                    <>
                      <ActivityIndicator
                        size="small"
                        color={theme.onPrimary}
                      />
                      <Text
                        style={[
                          styles.footerBtnText,
                          { color: theme.onPrimary },
                        ]}
                      >
                        {isUploadingImage
                          ? 'Đang tải ảnh lên...'
                          : 'Đang lưu...'}
                      </Text>
                    </>
                  ) : (
                    <>
                      <Check
                        size={16}
                        color={theme.onPrimary}
                        strokeWidth={2.6}
                      />
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.8}
                        style={[
                          styles.footerBtnText,
                          { color: theme.onPrimary },
                        ]}
                      >
                        {draft.grandTotal > 0
                          ? `Cập nhật • ${formatVnd(draft.grandTotal)}`
                          : 'Cập nhật'}
                      </Text>
                    </>
                  )}
                </LinearGradient>
              </Pressable>
            </View>
          )}
        </Animated.View>
      </KeyboardAvoidingView>

      <DatePickerModal
        visible={datePickerTarget !== null}
        title={
          datePickerTarget === 'start'
            ? 'Chọn ngày bắt đầu'
            : 'Chọn ngày kết thúc'
        }
        selectedIso={
          datePickerTarget === 'start'
            ? draft.startDate || getTodayIso()
            : draft.endDate || getTodayIso()
        }
        onSelect={(iso) => {
          if (datePickerTarget === 'start') {
            updateDraft({
              startDate: iso,
              endDate: draft.endDate < iso ? iso : draft.endDate,
            });
          } else {
            updateDraft({
              endDate: iso < draft.startDate ? draft.startDate : iso,
            });
          }
        }}
        onClose={() => setDatePickerTarget(null)}
      />
      <ToastBannerOverlay />

      {/* Full-Screen Zoomable Recruitment Image Viewer Modal (w_1600,q_auto) */}
      {Boolean(selectedJob.imageUrl?.trim()) && (
        <Modal
          visible={isImageViewerOpen}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setIsImageViewerOpen(false)}
        >
          <View style={styles.zoomOverlay}>
            {/* Tapping dark backdrop outside image closes modal */}
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setIsImageViewerOpen(false)}
            />

            {/* Floating Safe-Area Top Header Bar */}
            <View
              style={[
                styles.zoomTopBar,
                { paddingTop: Math.max(insets.top + 10, 20) },
              ]}
            >
              <Text style={styles.zoomTitle}>Ảnh tuyển dụng</Text>
              <View style={styles.zoomHeaderActions}>
                {Platform.OS === 'web' && (
                  <Pressable
                    accessibilityLabel="Đổi mức phóng to"
                    onPress={() =>
                      setWebZoomLevel((z) => (z === 1 ? 2 : 1))
                    }
                    style={styles.zoomLevelBtn}
                  >
                    {webZoomLevel === 1 ? (
                      <ZoomIn size={15} color="#FFFFFF" />
                    ) : (
                      <ZoomOut size={15} color="#FFFFFF" />
                    )}
                    <Text style={styles.zoomLevelText}>
                      {webZoomLevel === 1 ? '2x' : '1x'}
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  accessibilityLabel="Đóng ảnh phóng to"
                  onPress={() => setIsImageViewerOpen(false)}
                  style={styles.zoomCloseBtn}
                >
                  <X size={20} color="#FFFFFF" strokeWidth={2.5} />
                </Pressable>
              </View>
            </View>

            {/* Pinch-to-Zoom & Pan ScrollView */}
            <ScrollView
              style={styles.zoomScroll}
              contentContainerStyle={styles.zoomScrollContent}
              maximumZoomScale={3.5}
              minimumZoomScale={1}
              centerContent
              showsHorizontalScrollIndicator={false}
              showsVerticalScrollIndicator={false}
            >
              <Image
                source={{
                  uri: getOptimizedCloudinaryUrl(
                    selectedJob.imageUrl ?? '',
                    1600
                  ),
                }}
                style={[
                  {
                    width: Math.min(windowWidth - 24, 920),
                    height: Math.max(300, windowHeight - 150),
                  },
                  Platform.OS === 'web' &&
                    webZoomLevel === 2 && {
                      transform: [{ scale: 1.85 }],
                    },
                ]}
                contentFit="contain"
                cachePolicy="memory-disk"
                transition={180}
              />
            </ScrollView>
          </View>
        </Modal>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 6,
  },
  handle: {
    width: 44,
    height: 5,
    borderRadius: 999,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  content: {
    padding: 18,
    gap: 16,
  },
  titleSection: {
    gap: 10,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  catBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  catBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  timingText: {
    fontSize: 12,
    fontWeight: '500',
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  statusCard: {
    borderRadius: 16,
    borderWidth: 1.2,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  statusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  statusEmojiBox: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusCardTitle: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  toggleTrack: {
    width: 44,
    height: 24,
    borderRadius: 12,
    padding: 2,
    justifyContent: 'center',
  },
  toggleThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  infoCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  infoLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  infoIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  infoValue: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  daysChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  daysChipText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  shiftsList: {
    alignItems: 'flex-end',
    gap: 4,
    flexShrink: 1,
  },
  shiftPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  shiftPillText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  totalLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  totalAmount: {
    fontSize: 20,
    fontWeight: '800',
  },
  noteSection: {
    gap: 6,
  },
  noteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  noteLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  noteBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  noteText: {
    fontSize: 13,
    lineHeight: 19,
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 4,
    paddingBottom: 10,
  },
  secondaryFooterBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryFooterBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  footerBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  // Edit Mode styles
  editContainer: {
    gap: 14,
  },
  editHeading: {
    fontSize: 18,
    fontWeight: '800',
  },
  editField: {
    gap: 6,
  },
  editLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  editLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  editInput: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13.5,
    fontWeight: '600',
  },
  dateInputsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dateInputFlex: {
    flex: 1,
    textAlign: 'center',
  },
  addShiftChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  addShiftChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  editShiftsList: {
    gap: 8,
  },
  editShiftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  editShiftName: {
    fontSize: 12.5,
    fontWeight: '700',
    width: 68,
  },
  editShiftTimeInput: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    paddingVertical: 2,
  },
  editSalaryBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  modeTogglePill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  modeToggleText: {
    fontSize: 11,
    fontWeight: '700',
  },
  salaryBasisBar: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    padding: 3,
    gap: 4,
  },
  salaryBasisPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  salaryBasisText: {
    fontSize: 11.5,
  },
  salaryFormulaText: {
    fontSize: 11.5,
  },
  salaryHintBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  salaryHintText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 15,
  },
  dateCardBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 8,
    gap: 3,
  },
  dateMicroLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  dateCardValRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dateCardVal: {
    fontSize: 13.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  salaryTotalPreview: {
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  salaryInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1.25,
    paddingHorizontal: 12,
    height: 46,
  },
  salaryInputClean: {
    flex: 1,
    fontSize: 18,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
  },
  salaryCurrencySuffix: {
    fontSize: 15,
    fontWeight: '800',
    marginLeft: 6,
  },
  salaryEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dailyHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  editStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  editStatusLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  recruitmentImageCard: {
    width: '100%',
    height: 190,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  imageErrorFallback: {
    width: '100%',
    height: 120,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  imageErrorText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  recruitmentImage: {
    width: '100%',
    height: '100%',
  },
  imageBadgeOverlay: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(9, 13, 22, 0.58)',
    overflow: 'hidden',
  },
  imageBadgeText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  zoomOverlay: {
    flex: 1,
    backgroundColor: 'rgba(9, 13, 22, 0.96)',
  },
  zoomTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    paddingHorizontal: 18,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(9, 13, 22, 0.55)',
  },
  zoomTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  zoomHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  zoomLevelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  zoomLevelText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  zoomCloseBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomScroll: {
    width: '100%',
    height: '100%',
  },
  zoomScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 72,
  },
  zoomImage: {
    width: '100%',
    height: 560,
  },
  editImageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  editThumbWrap: {
    width: 80,
    height: 80,
    borderRadius: 12,
    position: 'relative',
  },
  editThumb: {
    width: 80,
    height: 80,
    borderRadius: 12,
  },
  editThumbRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editImageStatus: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  editImageAction: {
    fontSize: 12,
    fontWeight: '700',
  },
  editAttachBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  editAttachBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  stickyEditFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
  },
});
