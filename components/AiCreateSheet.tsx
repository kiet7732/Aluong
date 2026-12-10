import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { Image } from 'expo-image';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { File as ExpoFile } from 'expo-file-system';
import { LinearGradient } from 'expo-linear-gradient';
import {
  AlertTriangle,
  Briefcase,
  CalendarDays,
  Check,
  ImagePlus,
  Info,
  Pencil,
  Plus,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { useNotification } from '../context/NotificationContext';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { useSwipeDownSheet } from '../hooks/useSwipeDownSheet';
import { ApiError, parseJobSmart } from '../services/api';
import {
  persistLocalImageForOffline,
  uploadJobImageWithStatus,
} from '../services/cloudinary';
import { Job, ParsedJobPreview, Shift } from '../types/job';
import {
  formatDateRangeShort,
  formatFullDate,
  formatVnd,
  getTodayIso,
  shiftDateIso,
} from '../utils/formatters';
import {
  calculateTotalDays,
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
  PaymentStatusSelector,
  SalaryBasis,
  SalaryBasisEditor,
} from './ui';

function parseTimeRangeToMinutes(range: string): [number, number] | null {
  const match = range.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const start = Number(match[1]) * 60 + Number(match[2]);
  const end = Number(match[3]) * 60 + Number(match[4]);
  return [start, end];
}

function shiftsOverlap(a: Shift[], b: Shift[]): boolean {
  for (const sa of a) {
    const ra = parseTimeRangeToMinutes(sa.timeRange);
    for (const sb of b) {
      if (sa.shiftName === sb.shiftName) return true;
      const rb = parseTimeRangeToMinutes(sb.timeRange);
      if (ra && rb && ra[0] < rb[1] && rb[0] < ra[1]) {
        return true;
      }
    }
  }
  return false;
}

function findConflictingJob(
  preview: ParsedJobPreview | null,
  existingJobs: Job[]
): Job | null {
  if (!preview) return null;
  if (!isValidIsoDate(preview.startDate) || !isValidIsoDate(preview.endDate)) {
    return null;
  }
  const effectiveEndDate = isValidIsoDate(preview.endDate)
    ? preview.endDate
    : preview.startDate;
  for (const job of existingJobs) {
    const dateOverlaps =
      preview.startDate <= job.endDate && effectiveEndDate >= job.startDate;
    if (dateOverlaps && shiftsOverlap(preview.shifts, job.shifts)) {
      return job;
    }
  }
  return null;
}

function resolveSafeInitialDate(initialDate?: string): string {
  const trimmed = (initialDate ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (
      dt.getFullYear() === y &&
      dt.getMonth() === m - 1 &&
      dt.getDate() === d
    ) {
      return trimmed;
    }
  }
  return getTodayIso();
}

function createDefaultManualPreview(initialDate?: string): ParsedJobPreview {
  const date = resolveSafeInitialDate(initialDate);
  return recalculateJobTotals({
    jobName: '',
    startDate: date,
    endDate: date,
    shifts: [{ shiftName: 'Ca Sáng', timeRange: '07:00 - 11:00' }],
    payPerShift: 180_000,
    totalDays: 1,
    dailyTotal: 180_000,
    grandTotal: 180_000,
    isPackageSalary: false,
    status: 'UNPAID',
    note: '',
  });
}

export function AiCreateSheet() {
  const { theme, jobs, isAiSheetOpen, aiSheetOptions, closeAiSheet, addJob } =
    useApp();
  const { showNotification } = useNotification();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight(isAiSheetOpen);

  const [mode, setMode] = useState<'ai' | 'manual'>('ai');
  const [prompt, setPrompt] = useState('');
  const [preview, setPreview] = useState<ParsedJobPreview | null>(null);
  const [previewSource, setPreviewSource] = useState<'ai' | 'manual' | null>(
    null
  );
  const [salaryBasis, setSalaryBasis] = useState<SalaryBasis>('shift');
  const [dailyPayInput, setDailyPayInput] = useState<number>(0);
  const [usedOfflineFallback, setUsedOfflineFallback] = useState(false);
  const [parseNotice, setParseNotice] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [localImageUri, setLocalImageUri] = useState<string | null>(null);
  const [selectedAiRole, setSelectedAiRole] = useState<string | null>(null);
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [datePickerTarget, setDatePickerTarget] = useState<
    'start' | 'end' | null
  >(null);
  const promptInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const { translateY, panHandlers } = useSwipeDownSheet({
    visible: isAiSheetOpen,
    onClose: closeAiSheet,
  });

  // Initialize sheet tab & preselected date whenever the sheet opens
  useEffect(() => {
    if (isAiSheetOpen) {
      if (aiSheetOptions?.mode === 'manual') {
        const draft = createDefaultManualPreview(aiSheetOptions.initialDate);
        setMode('manual');
        setPreview(draft);
        setPreviewSource('manual');
        setSalaryBasis('shift');
        setDailyPayInput(draft.dailyTotal);
        setUsedOfflineFallback(false);
        setLocalImageUri(null);
        setSelectedAiRole(null);
        setShowOptionalDetails(false);
      } else {
        setMode('ai');
        if (previewSource !== 'ai') {
          setPreview(null);
          setPreviewSource(null);
          setSalaryBasis('shift');
          setDailyPayInput(0);
        }
      }
      setDatePickerTarget(null);
      setErrorMessage(null);
      setParseNotice(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAiSheetOpen, aiSheetOptions]);

  // Shimmer / pulse animation while AI is parsing
  const shimmerAnim = useRef(new Animated.Value(0.45)).current;
  useEffect(() => {
    if (!isParsing) {
      shimmerAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmerAnim, {
          toValue: 1,
          duration: 550,
          useNativeDriver: true,
        }),
        Animated.timing(shimmerAnim, {
          toValue: 0.45,
          duration: 550,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [isParsing, shimmerAnim]);

  const conflictingJob = useMemo(
    () => findConflictingJob(preview, jobs),
    [preview, jobs]
  );

  // Up to 5 unique most recently entered job names for the current signed-in/local account
  const recentJobNames = useMemo(() => {
    if (!Array.isArray(jobs) || jobs.length === 0) return [];
    const getSortTime = (j: (typeof jobs)[number]): number => {
      const createdMs =
        typeof j.createdAt === 'string' && j.createdAt
          ? Date.parse(j.createdAt)
          : NaN;
      if (Number.isFinite(createdMs)) return createdMs;
      return typeof j.updatedAt === 'number' && Number.isFinite(j.updatedAt)
        ? j.updatedAt
        : 0;
    };

    const sorted = [...jobs]
      .filter(
        (j) =>
          Boolean(j) &&
          !j.isDeleted &&
          typeof j.jobName === 'string' &&
          j.jobName.trim().length > 0
      )
      .sort((a, b) => getSortTime(b) - getSortTime(a));

    const seen = new Set<string>();
    const result: string[] = [];
    for (const job of sorted) {
      const clean = job.jobName.replace(/\s+/g, ' ').trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(clean);
      if (result.length >= 5) break;
    }
    return result;
  }, [jobs]);

  const updatePreview = (
    patch: Partial<ParsedJobPreview>,
    overrideBasis?: SalaryBasis,
    overrideDailyPay?: number
  ) => {
    const activeBasis = overrideBasis ?? salaryBasis;
    const activeDaily = overrideDailyPay ?? dailyPayInput;
    setPreview((curr) => {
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
    if (!preview || nextBasis === salaryBasis) return;
    const shiftCount = Math.max(1, preview.shifts.length);
    const totalDays = Math.max(1, preview.totalDays);

    if (nextBasis === 'day') {
      // If user typed 380k in 'shift' mode meaning total for all shifts in 1 day,
      // keep that exact 380k as the daily pay instead of doubling it!
      const nextDaily =
        salaryBasis === 'shift' ? preview.payPerShift : preview.dailyTotal;
      setSalaryBasis('day');
      setDailyPayInput(nextDaily);
      updatePreview(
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
          : Math.round(preview.grandTotal / Math.max(1, totalDays * shiftCount));
      setSalaryBasis('shift');
      updatePreview(
        {
          isPackageSalary: false,
          payPerShift: nextPayPerShift,
        },
        'shift'
      );
      return;
    }

    // nextBasis === 'package'
    setSalaryBasis('package');
    updatePreview(
      {
        isPackageSalary: true,
        payPerShift: 0,
        grandTotal: preview.grandTotal,
      },
      'package'
    );
  };

  const handleAnalyze = async () => {
    if (!prompt.trim() && !localImageUri) {
      setErrorMessage('Vui lòng nhập mô tả công việc hoặc đính kèm ảnh tuyển dụng để AI phân tích.');
      return;
    }

    setIsParsing(true);
    setErrorMessage(null);
    setParseNotice(null);
    setUsedOfflineFallback(false);

    try {
      let imagePayload: { base64: string; mimeType: string } | null = null;
      if (localImageUri) {
        try {
          const manipulated = await ImageManipulator.manipulateAsync(
            localImageUri,
            [{ resize: { width: 1280 } }],
            {
              compress: 0.82,
              format: ImageManipulator.SaveFormat.JPEG,
              base64: true,
            }
          );
          if (manipulated.base64) {
            imagePayload = {
              base64: manipulated.base64,
              mimeType: 'image/jpeg',
            };
          }
        } catch {
          // Fallback to reading raw file as base64 below
        }
        if (!imagePayload && Platform.OS !== 'web') {
          try {
            const rawB64 = await new ExpoFile(localImageUri).base64();
            if (rawB64) {
              imagePayload = { base64: rawB64, mimeType: 'image/jpeg' };
            }
          } catch {
            // Proceed with text-only if file cannot be read
          }
        }
      }

      const result = await parseJobSmart(prompt, {
        existingJobs: jobs,
        image: imagePayload,
        preferredRole: selectedAiRole,
      });
      const normalizedPreview = recalculateJobTotals({
        ...result.preview,
        endDate:
          result.preview.endDate < result.preview.startDate
            ? result.preview.startDate
            : result.preview.endDate,
      });
      setPreview(normalizedPreview);
      setPreviewSource('ai');
      if (normalizedPreview.isPackageSalary) {
        if (normalizedPreview.totalDays === 1) {
          setSalaryBasis('day');
          setDailyPayInput(normalizedPreview.grandTotal);
        } else {
          setSalaryBasis('package');
          setDailyPayInput(normalizedPreview.dailyTotal);
        }
      } else {
        setSalaryBasis('shift');
        setDailyPayInput(normalizedPreview.dailyTotal);
      }
      setUsedOfflineFallback(result.source === 'offline');
      if (result.notice) {
        setParseNotice(result.notice);
        showNotification({
          type: 'info',
          title: 'Chế độ bóc tách ngoại tuyến',
          message: result.notice,
        });
      }
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Không thể phân tích nội dung. Vui lòng thử lại hoặc dùng "Nhập tay".';
      setErrorMessage(msg);
      showNotification({
        type: 'warning',
        title: 'Không thể phân tích',
        message: msg,
      });
    } finally {
      setIsParsing(false);
    }
  };

  const handleToggleMode = () => {
    setErrorMessage(null);
    setParseNotice(null);
    if (mode === 'ai') {
      setMode('manual');
      if (!preview) {
        const defaultPreview = createDefaultManualPreview(
          aiSheetOptions?.initialDate
        );
        setPreview(defaultPreview);
        setPreviewSource('manual');
        setSalaryBasis('shift');
        setDailyPayInput(defaultPreview.dailyTotal);
      }
    } else {
      setMode('ai');
    }
  };

  const handleCancelPreview = () => {
    setPreview(null);
    setPreviewSource(null);
    setSalaryBasis('shift');
    setDailyPayInput(0);
    setLocalImageUri(null);
    setSelectedAiRole(null);
    setErrorMessage(null);
    setParseNotice(null);
    setUsedOfflineFallback(false);
    if (mode === 'manual') {
      setMode('ai');
    }
    setTimeout(() => {
      promptInputRef.current?.focus();
    }, 80);
  };

  const handlePickImage = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showNotification({
          type: 'warning',
          title: 'Chưa có quyền truy cập ảnh',
          message: 'Vui lòng cấp quyền thư viện ảnh trong Cài đặt thiết bị để đính kèm ảnh tuyển dụng.',
        });
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.85,
      });
      if (!result.canceled && result.assets[0]?.uri) {
        setLocalImageUri(result.assets[0].uri);
      }
    } catch {
      showNotification({
        type: 'error',
        title: 'Không thể mở thư viện ảnh',
        message: 'Trình duyệt hoặc thiết bị không hỗ trợ chọn ảnh lúc này.',
      });
    }
  };

  const handleMicPress = () => {
    showNotification({
      type: 'info',
      title: 'Nhập bằng giọng nói',
      message: 'Nhận diện giọng nói tiếng Việt sẽ sớm hỗ trợ trên bản build native iOS/Android.',
    });
  };

  const handleRemoveShift = (index: number) => {
    if (!preview || preview.shifts.length <= 1) return;
    const nextShifts = preview.shifts.filter((_, i) => i !== index);
    updatePreview({ shifts: nextShifts });
  };

  const handleAddShift = () => {
    if (!preview) return;
    updatePreview({
      shifts: [...preview.shifts, getNextDefaultShift(preview.shifts)],
    });
  };

  const handleUpdateShiftTime = (index: number, timeRange: string) => {
    if (!preview) return;
    const inferredShift = inferShiftNameFromTimeRange(timeRange);
    const nextShifts = preview.shifts.map((s, i) =>
      i === index
        ? {
            ...s,
            timeRange,
            ...(inferredShift ? { shiftName: inferredShift } : {}),
          }
        : s
    );
    updatePreview({ shifts: nextShifts });
  };

  const handleCycleShiftName = (index: number) => {
    if (!preview) return;
    const order: ('Ca Sáng' | 'Ca Chiều' | 'Ca Tối')[] = [
      'Ca Sáng',
      'Ca Chiều',
      'Ca Tối',
    ];
    const nextShifts = preview.shifts.map((s, i) => {
      if (i !== index) return s;
      const nextName = order[(order.indexOf(s.shiftName) + 1) % order.length];
      return { ...s, shiftName: nextName };
    });
    updatePreview({ shifts: nextShifts });
  };

  const shiftIsoDateBy = shiftDateIso;

  const handleConfirmSave = async () => {
    if (!preview) {
      setErrorMessage('Hãy bấm "Phân tích" hoặc "Nhập tay" trước khi xác nhận.');
      return;
    }
    // Strict required fields ONLY: Tên job, Ngày, Ca làm (lương/ghi chú/ảnh có thể để trống)
    if (!preview.jobName.trim()) {
      showNotification({
        type: 'warning',
        title: 'Thiếu tên công việc',
        message: 'Vui lòng nhập tên công việc trước khi lưu.',
      });
      return;
    }
    if (!isValidIsoDate(preview.startDate)) {
      showNotification({
        type: 'warning',
        title: 'Thiếu ngày bắt đầu',
        message: 'Vui lòng chọn ngày bắt đầu hợp lệ.',
      });
      return;
    }
    if (!isValidIsoDate(preview.endDate)) {
      showNotification({
        type: 'warning',
        title: 'Chưa chọn ngày kết thúc',
        message: 'Vui lòng chọn ngày kết thúc trước khi lưu lịch.',
      });
      return;
    }
    const finalizedShifts = preview.shifts.map((s) => {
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

    setIsSaving(true);
    try {
      let uploadedImageUrl = preview.imageUrl;
      if (localImageUri) {
        setIsUploadingImage(true);
        try {
          const uploadRes = await uploadJobImageWithStatus(localImageUri);
          uploadedImageUrl = uploadRes.url;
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
          uploadedImageUrl = await persistLocalImageForOffline(localImageUri);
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
        ...preview,
        jobName: preview.jobName.trim(),
        shifts: finalizedShifts,
        note: preview.note.trim(),
        imageUrl: uploadedImageUrl,
      });
      await addJob(normalized);

      if (Platform.OS !== 'web') {
        Vibration.vibrate(20);
      }

      showNotification({
        type: 'success',
        title: 'Đã lưu lịch làm việc',
        message: `${normalized.jobName} • ${formatVnd(normalized.grandTotal)}`,
      });

      setPreview(null);
      setPreviewSource(null);
      setSalaryBasis('shift');
      setDailyPayInput(0);
      setLocalImageUri(null);
      setSelectedAiRole(null);
      setShowOptionalDetails(false);
      setDatePickerTarget(null);
      setErrorMessage(null);
      setParseNotice(null);
      setUsedOfflineFallback(false);
      closeAiSheet();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể lưu công việc vào thiết bị.';
      showNotification({
        type: 'error',
        title: 'Lỗi lưu dữ liệu',
        message: msg,
      });
    } finally {
      setIsSaving(false);
      setIsUploadingImage(false);
    }
  };

  return (
    <Modal
      visible={isAiSheetOpen}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={closeAiSheet}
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
        <Pressable style={StyleSheet.absoluteFill} onPress={closeAiSheet} />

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

          {/* 1. Sheet Header */}
          <View
            style={[
              styles.header,
              { borderBottomColor: theme.surfaceContainer },
            ]}
          >
            <View style={styles.headerLeft}>
              <View
                style={[
                  styles.sparkleBox,
                  {
                    backgroundColor: theme.surfaceContainerLow,
                    borderColor: theme.primaryFixed,
                  },
                ]}
              >
                {mode === 'ai' ? (
                  <Sparkles size={16} color={theme.primaryContainer} />
                ) : (
                  <Pencil size={15} color={theme.primaryContainer} />
                )}
              </View>
              <Text style={[styles.headerTitle, { color: theme.onSurface }]}>
                {mode === 'ai' ? 'Tạo lịch với AI' : 'Nhập lịch thủ công'}
              </Text>
            </View>

            <Pressable
              onPress={closeAiSheet}
              style={[
                styles.closeBtn,
                { backgroundColor: theme.surfaceContainer },
              ]}
            >
              <X size={16} color={theme.onSurfaceVariant} strokeWidth={2.4} />
            </Pressable>
          </View>

          {/* Clean 2-Tab Mode Switcher: AI Analysis vs Manual Form */}
          <View style={styles.modeTabsWrap}>
            <View
              style={[
                styles.modeTabsBar,
                {
                  backgroundColor: theme.surfaceContainerLow,
                  borderColor: theme.outlineVariant,
                },
              ]}
            >
              <Pressable
                onPress={() => {
                  setErrorMessage(null);
                  setParseNotice(null);
                  if (previewSource !== 'ai') {
                    setPreview(null);
                    setPreviewSource(null);
                    setSalaryBasis('shift');
                    setDailyPayInput(0);
                  }
                  setMode('ai');
                }}
                style={[
                  styles.modeTabBtn,
                  mode === 'ai' && {
                    backgroundColor: theme.isDark
                      ? theme.primaryFixed
                      : theme.surfaceContainerLowest,
                    borderWidth: theme.isDark ? 1 : 0,
                    borderColor: theme.isDark ? theme.primary : 'transparent',
                    shadowColor: theme.onSurface,
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: 0.08,
                    shadowRadius: 4,
                    elevation: 2,
                  },
                ]}
              >
                <Sparkles
                  size={14}
                  color={mode === 'ai' ? theme.primary : theme.outline}
                />
                <Text
                  style={[
                    styles.modeTabText,
                    {
                      color:
                        mode === 'ai'
                          ? theme.primary
                          : theme.onSurfaceVariant,
                    },
                  ]}
                >
                  AI Phân tích
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  setErrorMessage(null);
                  setParseNotice(null);
                  setMode('manual');
                  if (!preview) {
                    const defaultPreview = createDefaultManualPreview(
                      aiSheetOptions?.initialDate
                    );
                    setPreview(defaultPreview);
                    setPreviewSource('manual');
                    setSalaryBasis('shift');
                    setDailyPayInput(defaultPreview.dailyTotal);
                  }
                }}
                style={[
                  styles.modeTabBtn,
                  mode === 'manual' && {
                    backgroundColor: theme.isDark
                      ? theme.primaryFixed
                      : theme.surfaceContainerLowest,
                    borderWidth: theme.isDark ? 1 : 0,
                    borderColor: theme.isDark ? theme.primary : 'transparent',
                    shadowColor: theme.onSurface,
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: 0.08,
                    shadowRadius: 4,
                    elevation: 2,
                  },
                ]}
              >
                <Pencil
                  size={14}
                  color={mode === 'manual' ? theme.primary : theme.outline}
                />
                <Text
                  style={[
                    styles.modeTabText,
                    {
                      color:
                        mode === 'manual'
                          ? theme.primary
                          : theme.onSurfaceVariant,
                    },
                  ]}
                >
                  Nhập tay
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Scrollable Body */}
          <ScrollView
            style={styles.body}
            contentContainerStyle={[styles.bodyContent, { paddingBottom: 24 }]}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            showsVerticalScrollIndicator={false}
          >
            {/* Step 1 vs Step 2 in AI Mode */}
            {mode === 'ai' && (!preview || previewSource !== 'ai') && (
              <View
                style={[
                  styles.promptBox,
                  {
                    backgroundColor: theme.surfaceContainerLow,
                    borderColor: theme.primaryContainer,
                    shadowColor: theme.shadowColor,
                  },
                ]}
              >
                <View
                  style={[
                    styles.promptHeader,
                    { justifyContent: 'space-between' },
                  ]}
                >
                  <View style={[styles.promptLabelRow, { flex: 1, minWidth: 0 }]}>
                    <View
                      style={[
                        styles.liveDot,
                        { backgroundColor: theme.primaryContainer },
                      ]}
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.promptLabel,
                        { color: theme.primary, flexShrink: 1 },
                      ]}
                    >
                      NHẬP THÔNG MINH
                    </Text>
                  </View>
                  {(prompt.trim().length > 0 ||
                    Boolean(localImageUri) ||
                    Boolean(selectedAiRole)) && (
                    <Pressable
                      onPress={() => {
                        setPrompt('');
                        setLocalImageUri(null);
                        setSelectedAiRole(null);
                      }}
                      hitSlop={8}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: 999,
                        backgroundColor: theme.dangerBg,
                        borderWidth: 1,
                        borderColor: theme.danger,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: '800',
                          color: theme.danger,
                        }}
                      >
                        Xóa
                      </Text>
                    </Pressable>
                  )}
                </View>

                <View
                  style={[
                    styles.textAreaWrap,
                    {
                      backgroundColor: theme.surfaceContainerLowest,
                      borderColor: theme.outlineVariant,
                    },
                  ]}
                >
                  <TextInput
                    ref={promptInputRef}
                    multiline
                    numberOfLines={4}
                    value={prompt}
                    onChangeText={setPrompt}
                    placeholder={'VD: helper kênh chợ 12/11 ca chiều 12h 16h 300k\nHoặc dán tin / chọn ảnh chụp bài tuyển dụng bên dưới...'}
                    placeholderTextColor={theme.outline}
                    style={[
                      styles.textArea,
                      { color: theme.onSurface, minHeight: 84 },
                    ]}
                  />
                </View>

                {/* Attach Recruitment Screenshot for AI OCR */}
                <View style={styles.aiAttachRow}>
                  {localImageUri ? (
                    <View
                      style={[
                        styles.aiAttachedPill,
                        {
                          backgroundColor: theme.surfaceContainerLowest,
                          borderColor: theme.primary,
                        },
                      ]}
                    >
                      <Image
                        source={{ uri: localImageUri }}
                        style={[
                          styles.aiAttachedThumb,
                          { backgroundColor: theme.surfaceContainerHigh },
                        ]}
                        contentFit="cover"
                      />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: 12,
                            fontWeight: '700',
                            color: theme.onSurface,
                          }}
                        >
                          Ảnh tin tuyển dụng (AI sẽ đọc)
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => void handlePickImage()}
                        disabled={isParsing}
                        hitSlop={6}
                        style={{ paddingHorizontal: 6, paddingVertical: 4 }}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: theme.primary,
                          }}
                        >
                          Đổi
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityLabel="Xóa ảnh tuyển dụng"
                        onPress={() => setLocalImageUri(null)}
                        disabled={isParsing}
                        hitSlop={6}
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 12,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: theme.dangerBg,
                        }}
                      >
                        <X size={13} color={theme.danger} strokeWidth={2.5} />
                      </Pressable>
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => void handlePickImage()}
                      disabled={isParsing}
                      style={({ pressed }) => [
                        styles.aiAttachBtn,
                        {
                          backgroundColor: theme.surfaceContainerLowest,
                          borderColor: theme.primary,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <ImagePlus size={15} color={theme.primary} />
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: 12,
                          fontWeight: '700',
                          color: theme.primary,
                        }}
                      >
                        Chọn ảnh tuyển dụng để AI đọc
                      </Text>
                    </Pressable>
                  )}
                </View>

                {/* Role Selector Row (PB / PG / SUP / Leader / Helper) for Multi-Role Recruitment Posts */}
                <View style={styles.aiRoleRow}>
                  <Text
                    style={[styles.aiRoleLabel, { color: theme.outline }]}
                  >
                    Vị trí:
                  </Text>
                  <ScrollView
                    horizontal
                    nestedScrollEnabled
                    showsHorizontalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={styles.aiRoleChipsWrap}
                  >
                    {(['PB', 'PG', 'SUP', 'Leader', 'Helper'] as const).map(
                      (role) => {
                        const active = selectedAiRole === role;
                        return (
                          <Pressable
                            key={role}
                            disabled={isParsing}
                            onPress={() => {
                              if (Platform.OS !== 'web') {
                                Vibration.vibrate(10);
                              }
                              setSelectedAiRole((curr) =>
                                curr === role ? null : role
                              );
                            }}
                            style={({ pressed }) => [
                              styles.aiRoleChip,
                              {
                                backgroundColor: active
                                  ? theme.primaryFixed
                                  : theme.surfaceContainerLowest,
                                borderColor: active
                                  ? theme.primary
                                  : theme.outlineVariant,
                                opacity: pressed ? 0.78 : 1,
                              },
                            ]}
                          >
                            {active && (
                              <Check
                                size={11}
                                color={theme.primary}
                                strokeWidth={2.8}
                              />
                            )}
                            <Text
                              style={[
                                styles.aiRoleChipText,
                                {
                                  color: active
                                    ? theme.primary
                                    : theme.onSurfaceVariant,
                                },
                              ]}
                            >
                              {role}
                            </Text>
                          </Pressable>
                        );
                      }
                    )}
                  </ScrollView>
                </View>

                {/* Prominent Full-Width Analyze CTA */}
                <Pressable
                  onPress={handleAnalyze}
                  disabled={isParsing}
                  style={({ pressed }) => [pressed && { opacity: 0.9 }]}
                >
                  <Animated.View style={{ opacity: shimmerAnim }}>
                    <LinearGradient
                      colors={theme.buttonGradient}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={[styles.analyzeBtn, { height: 46, borderRadius: 14 }]}
                    >
                      {isParsing ? (
                        <>
                          <ActivityIndicator
                            size="small"
                            color={theme.onPrimary}
                          />
                          <Text
                            style={[
                              styles.analyzeBtnText,
                              { color: theme.onPrimary, fontSize: 14 },
                            ]}
                          >
                            AI đang bóc tách thông minh...
                          </Text>
                        </>
                      ) : (
                        <>
                          <Wand2 size={16} color={theme.onPrimary} />
                          <Text
                            style={[
                              styles.analyzeBtnText,
                              { color: theme.onPrimary, fontSize: 14 },
                            ]}
                          >
                            Phân tích thông minh
                          </Text>
                        </>
                      )}
                    </LinearGradient>
                  </Animated.View>
                </Pressable>

                {errorMessage && (
                  <Text style={[styles.errorText, { color: theme.danger }]}>
                    {errorMessage}
                  </Text>
                )}

                {parseNotice && (
                  <Text
                    style={[styles.errorText, { color: theme.statusUnpaid }]}
                  >
                    ℹ️ {parseNotice}
                  </Text>
                )}
              </View>
            )}

            {/* Compact Step 2 Bar in AI Mode when Preview is ready */}
            {mode === 'ai' && preview && previewSource === 'ai' && (
              <View
                style={[
                  styles.aiCompactBanner,
                  {
                    backgroundColor: theme.surfaceContainerLow,
                    borderColor: theme.primaryFixed,
                  },
                ]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '800',
                      color: theme.primary,
                    }}
                  >
                    ✨ KẾT QUẢ PHÂN TÍCH TỪ AI
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 12,
                      color: theme.onSurfaceVariant,
                    }}
                  >
                    {prompt.trim() || 'Trích xuất từ ảnh tuyển dụng'}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    setPreview(null);
                    setPreviewSource(null);
                    setSalaryBasis('shift');
                    setDailyPayInput(0);
                    setErrorMessage(null);
                    setParseNotice(null);
                  }}
                  style={[
                    styles.repromptBtn,
                    { backgroundColor: theme.primaryFixed },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '700',
                      color: theme.primary,
                    }}
                  >
                    Nhập lại
                  </Text>
                </Pressable>
              </View>
            )}

            {/* Shimmer Skeleton Preview while parsing */}
            {isParsing && !preview && (
              <Animated.View
                style={[
                  styles.skeletonCard,
                  {
                    backgroundColor: theme.surfaceContainerLow,
                    borderColor: theme.outlineVariant,
                    opacity: shimmerAnim,
                  },
                ]}
              >
                <View
                  style={[
                    styles.skeletonLine,
                    { width: '48%', backgroundColor: theme.surfaceContainerHigh },
                  ]}
                />
                <View
                  style={[
                    styles.skeletonLine,
                    { width: '80%', height: 18, backgroundColor: theme.surfaceContainerHigh },
                  ]}
                />
                <View
                  style={[
                    styles.skeletonLine,
                    { width: '65%', backgroundColor: theme.surfaceContainerHigh },
                  ]}
                />
              </Animated.View>
            )}

            {/* Step 2: Clean Streamlined Form & Confirm Actions */}
            {preview && (mode === 'manual' || previewSource === 'ai') && (
              <View style={styles.cleanFormContainer}>
                {mode === 'ai' && usedOfflineFallback && (
                  <View style={styles.previewHeader}>
                    <View
                      style={[
                        styles.aiBadge,
                        { backgroundColor: theme.statusUnpaidBg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.aiBadgeText,
                          { color: theme.statusUnpaid },
                        ]}
                      >
                        ⚡ Đã phân tích ngoại tuyến — chạm để sửa
                      </Text>
                    </View>
                  </View>
                )}

                {/* Schedule Conflict Alert */}
                {conflictingJob && (
                  <View
                    style={[
                      styles.conflictBanner,
                      {
                        backgroundColor: theme.statusUnpaidBg,
                        borderColor: theme.statusUnpaid,
                      },
                    ]}
                  >
                    <AlertTriangle size={15} color={theme.statusUnpaid} />
                    <Text
                      style={[
                        styles.conflictText,
                        { color: theme.statusUnpaid },
                      ]}
                    >
                      Trùng lịch với "{conflictingJob.jobName}" (
                      {formatDateRangeShort(
                        conflictingJob.startDate,
                        conflictingJob.endDate
                      )}
                      )
                    </Text>
                  </View>
                )}

                {/* 1. Job Name */}
                <View style={styles.formSection}>
                  <Text style={[styles.fieldLabel, { color: theme.outline }]}>
                    TÊN CÔNG VIỆC
                  </Text>
                  <View
                    style={[
                      styles.cleanInputBox,
                      {
                        backgroundColor: theme.surfaceContainerLow,
                        borderColor: theme.outlineVariant,
                      },
                    ]}
                  >
                    <Briefcase size={16} color={theme.primary} />
                    <TextInput
                      value={preview.jobName}
                      onChangeText={(text) => updatePreview({ jobName: text })}
                      placeholder="VD: Phục vụ tiệc cưới, PB sự kiện..."
                      placeholderTextColor={theme.outline}
                      style={[styles.cleanTextInput, { color: theme.onSurface }]}
                    />
                  </View>
                  {recentJobNames.length > 0 && (
                    <ScrollView
                      horizontal
                      nestedScrollEnabled
                      showsHorizontalScrollIndicator={false}
                      keyboardShouldPersistTaps="handled"
                      contentContainerStyle={styles.recentChipsRow}
                    >
                      {recentJobNames.map((name) => {
                        const isSelected =
                          preview.jobName.replace(/\s+/g, ' ').trim().toLowerCase() ===
                          name.toLowerCase();
                        return (
                          <Pressable
                            key={name}
                            disabled={isSaving}
                            onPress={() => {
                              if (isSaving) return;
                              if (Platform.OS !== 'web') {
                                Vibration.vibrate(10);
                              }
                              updatePreview({ jobName: name });
                            }}
                            style={({ pressed }) => [
                              styles.recentChip,
                              {
                                backgroundColor: isSelected
                                  ? theme.primaryFixed
                                  : theme.surfaceContainerLow,
                                borderColor: isSelected
                                  ? theme.primary
                                  : theme.outlineVariant,
                                opacity: pressed ? 0.78 : 1,
                              },
                            ]}
                          >
                            <Text
                              numberOfLines={1}
                              ellipsizeMode="tail"
                              style={[
                                styles.recentChipText,
                                {
                                  color: isSelected
                                    ? theme.primary
                                    : theme.onSurfaceVariant,
                                },
                              ]}
                            >
                              {name}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  )}
                </View>

                {/* 2. Date Range */}
                <View style={styles.formSection}>
                  <View style={styles.sectionHeaderRow}>
                    <Text style={[styles.fieldLabel, { color: theme.outline }]}>
                      NGÀY LÀM VIỆC
                    </Text>
                    <View
                      style={[
                        styles.daysPill,
                        { backgroundColor: theme.primaryFixed },
                      ]}
                    >
                      <Text
                        style={[styles.daysPillText, { color: theme.primary }]}
                      >
                        {preview.totalDays} ngày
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
                              color: isValidIsoDate(preview.startDate)
                                ? theme.onSurface
                                : theme.outline,
                            },
                          ]}
                        >
                          {isValidIsoDate(preview.startDate)
                            ? formatFullDate(preview.startDate)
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
                              color: isValidIsoDate(preview.endDate)
                                ? theme.onSurface
                                : theme.outline,
                            },
                          ]}
                        >
                          {isValidIsoDate(preview.endDate)
                            ? formatFullDate(preview.endDate)
                            : 'Chọn ngày'}
                        </Text>
                      </View>
                    </Pressable>
                  </View>

                  <View style={styles.quickDatesRow}>
                    {(() => {
                      const today = getTodayIso();
                      const tomorrow = shiftIsoDateBy(today, 1);
                      const isToday =
                        preview.startDate === today &&
                        preview.endDate === today;
                      const isTomorrow =
                        preview.startDate === tomorrow &&
                        preview.endDate === tomorrow;
                      return (
                        <>
                          <Pressable
                            onPress={() =>
                              updatePreview({ startDate: today, endDate: today })
                            }
                            style={[
                              styles.quickDateChip,
                              {
                                backgroundColor: isToday
                                  ? theme.primaryFixed
                                  : theme.surfaceContainerLow,
                                borderColor: isToday
                                  ? theme.primary
                                  : theme.outlineVariant,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.quickDateText,
                                {
                                  color: isToday
                                    ? theme.primary
                                    : theme.onSurfaceVariant,
                                },
                              ]}
                            >
                              Hôm nay
                            </Text>
                          </Pressable>
                          <Pressable
                            onPress={() =>
                              updatePreview({
                                startDate: tomorrow,
                                endDate: tomorrow,
                              })
                            }
                            style={[
                              styles.quickDateChip,
                              {
                                backgroundColor: isTomorrow
                                  ? theme.primaryFixed
                                  : theme.surfaceContainerLow,
                                borderColor: isTomorrow
                                  ? theme.primary
                                  : theme.outlineVariant,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.quickDateText,
                                {
                                  color: isTomorrow
                                    ? theme.primary
                                    : theme.onSurfaceVariant,
                                },
                              ]}
                            >
                              Ngày mai
                            </Text>
                          </Pressable>
                          <Pressable
                            onPress={() =>
                              updatePreview({
                                endDate: shiftIsoDateBy(preview.endDate, 1),
                              })
                            }
                            style={[
                              styles.quickDateChip,
                              {
                                backgroundColor: theme.surfaceContainerLow,
                                borderColor: theme.outlineVariant,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.quickDateText,
                                { color: theme.primary },
                              ]}
                            >
                              +1 ngày
                            </Text>
                          </Pressable>
                        </>
                      );
                    })()}
                  </View>
                </View>

                {/* 3. Shifts */}
                <View style={styles.formSection}>
                  <View style={styles.sectionHeaderRow}>
                    <Text style={[styles.fieldLabel, { color: theme.outline }]}>
                      CA LÀM VIỆC ({preview.shifts.length} CA)
                    </Text>
                    <Pressable
                      onPress={handleAddShift}
                      style={[
                        styles.addShiftBtn,
                        { backgroundColor: theme.primaryFixed },
                      ]}
                    >
                      <Plus size={13} color={theme.primary} />
                      <Text
                        style={[
                          styles.addShiftText,
                          { color: theme.primary },
                        ]}
                      >
                        Thêm ca
                      </Text>
                    </Pressable>
                  </View>

                  <View style={{ gap: 8 }}>
                    {preview.shifts.map((shift, idx) => (
                      <View
                        key={`shift-row-${idx}`}
                        style={[
                          styles.editableShiftRow,
                          {
                            backgroundColor: theme.surfaceContainerLow,
                            borderColor: theme.outlineVariant,
                          },
                        ]}
                      >
                        <Pressable
                          onPress={() => handleCycleShiftName(idx)}
                          style={[
                            styles.shiftNameToggle,
                            {
                              backgroundColor:
                                shift.shiftName === 'Ca Sáng'
                                  ? theme.statusUnpaidBg
                                  : shift.shiftName === 'Ca Chiều'
                                    ? theme.primaryFixed
                                    : theme.secondaryFixed,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.shiftNameToggleText,
                              {
                                color:
                                  shift.shiftName === 'Ca Sáng'
                                    ? theme.statusUnpaid
                                    : shift.shiftName === 'Ca Chiều'
                                      ? theme.primary
                                      : theme.secondary,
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

                        {preview.shifts.length > 1 && (
                          <Pressable
                            onPress={() => handleRemoveShift(idx)}
                            hitSlop={8}
                            style={[
                              styles.removeShiftBtn,
                              { backgroundColor: theme.dangerBg },
                            ]}
                          >
                            <X size={13} color={theme.danger} />
                          </Pressable>
                        )}
                      </View>
                    ))}
                  </View>
                </View>

                {/* 4. Salary Box (Shared 3-Mode Editor) */}
                <SalaryBasisEditor
                  salaryBasis={salaryBasis}
                  dailyPayInput={dailyPayInput}
                  payPerShift={preview.payPerShift}
                  grandTotal={preview.grandTotal}
                  shiftCount={preview.shifts.length}
                  totalDays={preview.totalDays}
                  onSelectBasis={handleSelectSalaryBasis}
                  onChangeAmount={(digits) => {
                    if (salaryBasis === 'day') {
                      setDailyPayInput(digits);
                      updatePreview({}, 'day', digits);
                    } else if (salaryBasis === 'package') {
                      updatePreview(
                        { isPackageSalary: true, grandTotal: digits },
                        'package'
                      );
                    } else {
                      updatePreview(
                        { isPackageSalary: false, payPerShift: digits },
                        'shift'
                      );
                    }
                  }}
                />

                {/* 5. Payment Status (Shared 2-Pill Selector) */}
                <View style={styles.formSection}>
                  <Text style={[styles.fieldLabel, { color: theme.outline }]}>
                    TRẠNG THÁI LƯƠNG
                  </Text>
                  <PaymentStatusSelector
                    value={preview.status}
                    onChange={(status) => updatePreview({ status })}
                  />
                </View>

                {/* 6. Optional Details (Collapsible Note & Image to keep form clutter-free) */}
                {showOptionalDetails ||
                Boolean(preview.note.trim()) ||
                Boolean(localImageUri) ? (
                  <View style={styles.formSection}>
                    <View style={styles.sectionHeaderRow}>
                      <Text style={[styles.fieldLabel, { color: theme.outline }]}>
                        GHI CHÚ & ẢNH (TÙY CHỌN)
                      </Text>
                      {!preview.note.trim() && !localImageUri && (
                        <Pressable
                          onPress={() => setShowOptionalDetails(false)}
                          hitSlop={8}
                        >
                          <Text
                            style={{
                              fontSize: 11.5,
                              fontWeight: '700',
                              color: theme.outline,
                            }}
                          >
                            Thu gọn
                          </Text>
                        </Pressable>
                      )}
                    </View>
                    <View
                      style={[
                        styles.noteInputWrap,
                        {
                          backgroundColor: theme.surfaceContainerLow,
                          borderColor: theme.outlineVariant,
                        },
                      ]}
                    >
                      <Pencil size={14} color={theme.outline} />
                      <TextInput
                        value={preview.note}
                        onChangeText={(text) => updatePreview({ note: text })}
                        placeholder="Địa chỉ, đồng phục, người liên hệ..."
                        placeholderTextColor={theme.outline}
                        style={[styles.noteInput, { color: theme.onSurface }]}
                      />
                    </View>

                    <View style={styles.imageAttachSection}>
                      {localImageUri ? (
                        <View style={styles.thumbRow}>
                          <View style={styles.thumbWrap}>
                            <Image
                              source={{ uri: localImageUri }}
                              style={[
                                styles.thumbImage,
                                { backgroundColor: theme.surfaceContainerHigh },
                              ]}
                              contentFit="cover"
                              cachePolicy="memory-disk"
                              transition={180}
                            />
                            <Pressable
                              accessibilityLabel="Xóa ảnh đính kèm"
                              onPress={() => {
                                setLocalImageUri(null);
                                updatePreview({ imageUrl: undefined });
                              }}
                              style={[
                                styles.thumbRemoveBtn,
                                { backgroundColor: theme.danger },
                              ]}
                            >
                              <X size={12} color={theme.onPrimary} strokeWidth={2.8} />
                            </Pressable>
                          </View>
                          <View style={{ flex: 1, gap: 4 }}>
                            <Text
                              style={[
                                styles.thumbTitle,
                                { color: theme.onSurface },
                              ]}
                            >
                              Ảnh tuyển dụng đã chọn
                            </Text>
                            <Pressable onPress={() => void handlePickImage()}>
                              <Text
                                style={[
                                  styles.thumbChangeText,
                                  { color: theme.primary },
                                ]}
                              >
                                Đổi ảnh khác
                              </Text>
                            </Pressable>
                          </View>
                        </View>
                      ) : (
                        <Pressable
                          onPress={() => void handlePickImage()}
                          style={[
                            styles.attachImageBtn,
                            {
                              backgroundColor: theme.surfaceContainerLow,
                              borderColor: theme.outlineVariant,
                            },
                          ]}
                        >
                          <ImagePlus size={16} color={theme.primary} />
                          <Text
                            style={[
                              styles.attachImageText,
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
                  <Pressable
                    onPress={() => setShowOptionalDetails(true)}
                    style={({ pressed }) => [
                      styles.optionalToggleBtn,
                      {
                        backgroundColor: theme.surfaceContainerLow,
                        borderColor: theme.outlineVariant,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                  >
                    <Plus size={14} color={theme.primary} />
                    <Text
                      style={[
                        styles.optionalToggleText,
                        { color: theme.onSurfaceVariant },
                      ]}
                    >
                      Thêm ghi chú hoặc ảnh tuyển dụng (tùy chọn)
                    </Text>
                  </Pressable>
                )}
              </View>
            )}

            {/* Hint Banner (only shown before preview form opens) */}
            {!preview && (
              <View
                style={[
                  styles.hintBanner,
                  {
                    backgroundColor: theme.surfaceContainerLow,
                    borderColor: theme.primaryFixed,
                  },
                ]}
              >
                <Info size={15} color={theme.primaryContainer} />
                <Text
                  style={[styles.hintText, { color: theme.onSurfaceVariant }]}
                >
                  Dán tin tuyển dụng hoặc bảng lương — AI sẽ tự điền ngày, ca và tiền lương để bạn kiểm tra.
                </Text>
              </View>
            )}
          </ScrollView>

          {/* Sticky Footer Action Bar (always reachable without scrolling) */}
          {preview && (mode === 'manual' || previewSource === 'ai') && (
            <View
              style={[
                styles.stickyFooter,
                {
                  backgroundColor: theme.surfaceContainerLowest,
                  borderTopColor: theme.outlineVariant,
                  paddingBottom:
                    keyboardHeight > 0 ? 10 : Math.max(14, insets.bottom + 8),
                },
              ]}
            >
              <Pressable
                onPress={handleCancelPreview}
                disabled={isSaving}
                style={[
                  styles.cancelBtn,
                  {
                    borderColor: theme.outlineVariant,
                    backgroundColor: theme.surfaceContainerLow,
                  },
                ]}
              >
                <X size={16} color={theme.onSurfaceVariant} />
                <Text
                  style={[
                    styles.cancelBtnText,
                    { color: theme.onSurface },
                  ]}
                >
                  Hủy
                </Text>
              </Pressable>

              <Pressable
                onPress={() => void handleConfirmSave()}
                disabled={isSaving}
                style={styles.confirmBtnWrap}
              >
                <LinearGradient
                  colors={theme.buttonGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.confirmBtn}
                >
                  {isSaving ? (
                    <>
                      <ActivityIndicator
                        size="small"
                        color={theme.onPrimary}
                      />
                      <Text
                        style={[
                          styles.confirmBtnText,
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
                        strokeWidth={2.8}
                      />
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.82}
                        style={[
                          styles.confirmBtnText,
                          { color: theme.onPrimary },
                        ]}
                      >
                        {preview.grandTotal > 0
                          ? `Lưu • ${formatVnd(preview.grandTotal)}`
                          : 'Lưu lịch'}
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
            ? preview?.startDate || getTodayIso()
            : preview?.endDate || preview?.startDate || getTodayIso()
        }
        minDateIso={
          datePickerTarget === 'end' && preview?.startDate
            ? preview.startDate
            : undefined
        }
        onSelect={(iso) => {
          if (!preview) return;
          if (datePickerTarget === 'start') {
            updatePreview({
              startDate: iso,
              endDate:
                preview.endDate && preview.endDate < iso
                  ? iso
                  : preview.endDate,
            });
          } else {
            updatePreview({
              endDate: iso < preview.startDate ? preview.startDate : iso,
            });
          }
        }}
        onClose={() => setDatePickerTarget(null)}
      />
      <ToastBannerOverlay />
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sparkleBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  betaPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  betaText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  manualBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  manualBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flexShrink: 1,
  },
  bodyContent: {
    padding: 18,
    gap: 12,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
  },
  successText: {
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  promptBox: {
    borderRadius: 20,
    padding: 14,
    borderWidth: 1.5,
    gap: 10,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 4,
  },
  promptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  promptLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  promptLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  textAreaWrap: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
  },
  textArea: {
    fontSize: 13.5,
    lineHeight: 20,
    minHeight: 62,
    textAlignVertical: 'top',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  micBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsRow: {
    gap: 6,
    paddingRight: 4,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  analyzeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  analyzeBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
  },
  skeletonCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  skeletonLine: {
    height: 12,
    borderRadius: 6,
  },
  conflictBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  conflictText: {
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
    lineHeight: 17,
  },
  previewCard: {
    borderRadius: 16,
    borderWidth: 1.2,
    padding: 14,
    gap: 12,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  aiBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  aiBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  accuracyText: {
    fontSize: 11,
    fontWeight: '500',
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  jobNameInput: {
    fontSize: 16,
    fontWeight: '800',
    paddingVertical: 2,
  },
  jobIconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateSection: {
    gap: 6,
  },
  dateHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dateLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dateSummaryText: {
    fontSize: 13,
    fontWeight: '700',
  },
  daysPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  daysPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  dateInputsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dateInput: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  shiftsSection: {
    gap: 6,
  },
  shiftChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  shiftChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  shiftChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  addShiftBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  addShiftText: {
    fontSize: 12,
    fontWeight: '700',
  },
  salaryBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  salaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  salaryLabel: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  salaryModePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  salaryModeText: {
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
  cleanFormContainer: {
    gap: 16,
  },
  formSection: {
    gap: 8,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cleanInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 46,
  },
  cleanTextInput: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '700',
    paddingVertical: 0,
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
  statusPillsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statusPillBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
  },
  statusPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  salaryEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  salaryInput: {
    width: 126,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 14,
    fontWeight: '700',
  },
  salaryFormula: {
    fontSize: 11.5,
  },
  salaryGrand: {
    fontSize: 17,
    fontWeight: '800',
  },
  salaryDaily: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  statusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusLabel: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  noteInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  noteInput: {
    flex: 1,
    fontSize: 12.5,
  },
  imageAttachSection: {
    marginTop: 2,
  },
  attachImageBtn: {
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
  attachImageText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  thumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  thumbWrap: {
    width: 80,
    height: 80,
    borderRadius: 12,
    position: 'relative',
  },
  thumbImage: {
    width: 80,
    height: 80,
    borderRadius: 12,
  },
  thumbRemoveBtn: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  thumbChangeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  hintBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  hintText: {
    flex: 1,
    fontSize: 11.5,
  },
  cardActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    marginTop: 2,
    borderTopWidth: 1,
  },
  cancelBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  cancelBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  confirmBtnWrap: {
    flex: 1.4,
  },
  confirmBtn: {
    height: 46,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  confirmBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
  modeTabsWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
  },
  modeTabsBar: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  modeTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
  },
  modeTabText: {
    fontSize: 13,
    fontWeight: '700',
  },
  quickDatesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  quickDateChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  quickDateText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  editableShiftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    padding: 8,
  },
  shiftNameToggle: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 9,
  },
  shiftNameToggleText: {
    fontSize: 12,
    fontWeight: '800',
  },
  shiftTimeInput: {
    flex: 1,
    height: 36,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    fontSize: 13,
    fontWeight: '600',
  },
  removeShiftBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiAttachRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  aiAttachBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingHorizontal: 10,
  },
  aiAttachedPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 8,
  },
  aiAttachedThumb: {
    width: 28,
    height: 28,
    borderRadius: 6,
  },
  aiCompactBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  repromptBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  recentChipsRow: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: 6,
    paddingTop: 6,
    paddingRight: 8,
  },
  recentChip: {
    maxWidth: 160,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  recentChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  aiRoleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  aiRoleLabel: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  aiRoleChipsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  aiRoleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  aiRoleChipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  optionalToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  optionalToggleText: {
    fontSize: 12,
    fontWeight: '600',
  },
  stickyFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
  },
});
