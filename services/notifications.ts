import { Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Job } from '../types/job';

const REMINDER_KEY = 'work_salary_reminder_enabled_v1';
const ANDROID_CHANNEL_ID = 'shift-reminders';

// Show local shift reminder banners even when the app is in the foreground
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export function loadReminderPreference(): boolean {
  if (Platform.OS === 'web' && typeof globalThis.localStorage !== 'undefined') {
    try {
      const saved = globalThis.localStorage.getItem(REMINDER_KEY);
      return saved === null ? false : saved === 'true';
    } catch {
      return false;
    }
  }
  return false;
}

export async function loadReminderPreferenceAsync(): Promise<boolean> {
  try {
    const saved = await AsyncStorage.getItem(REMINDER_KEY);
    return saved === null ? false : saved === 'true';
  } catch {
    return false;
  }
}

export function saveReminderPreference(enabled: boolean): void {
  if (Platform.OS === 'web' && typeof globalThis.localStorage !== 'undefined') {
    try {
      globalThis.localStorage.setItem(REMINDER_KEY, String(enabled));
    } catch {
      // ignore
    }
  }
  void AsyncStorage.setItem(REMINDER_KEY, String(enabled)).catch(() => {});
}

export type PermissionOutcome = 'granted' | 'denied' | 'unsupported';

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: 'Nhắc nhở ca làm việc',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 200, 250],
      enableVibrate: true,
      sound: 'default',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      lightColor: '#2563EB',
    });
  } catch {
    // ignore channel setup error on unsupported devices
  }
}

/**
 * Requests system notification permission on Android 13+ (POST_NOTIFICATIONS),
 * iOS, and Web browsers when the user enables reminders or needs alerts.
 */
export async function requestNotificationPermission(): Promise<PermissionOutcome> {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    if (window.Notification.permission === 'granted') return 'granted';
    if (window.Notification.permission === 'denied') return 'denied';
    try {
      const result = await window.Notification.requestPermission();
      return result === 'granted' ? 'granted' : 'denied';
    } catch {
      return 'denied';
    }
  }

  try {
    await ensureAndroidChannel();
    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) return 'granted';

    const requested = await Notifications.requestPermissionsAsync();
    return requested.granted ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

export function openAppSystemSettings(): void {
  if (Platform.OS === 'web') return;
  void Linking.openSettings().catch(() => {});
}

function parseStartTimeToHoursMinutes(timeRange: string): [number, number] | null {
  const m = timeRange.match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return [h, min];
}

interface PendingShiftTrigger {
  triggerDate: Date;
  title: string;
  body: string;
}

function collectUpcomingShiftTriggers(jobs: Job[]): PendingShiftTrigger[] {
  const nowMs = Date.now();
  const pendingTriggers: PendingShiftTrigger[] = [];

  for (const job of jobs) {
    if (job.isDeleted) continue;
    const startParts = (job.startDate || '').split('-').map(Number);
    const endParts = (job.endDate || '').split('-').map(Number);
    if (
      startParts.length !== 3 ||
      endParts.length !== 3 ||
      startParts.some(Number.isNaN) ||
      endParts.some(Number.isNaN)
    ) {
      continue;
    }

    const cursor = new Date(startParts[0], startParts[1] - 1, startParts[2]);
    const endDate = new Date(endParts[0], endParts[1] - 1, endParts[2]);

    let guardDays = 0;
    while (cursor <= endDate && guardDays < 31) {
      guardDays += 1;
      const shifts = Array.isArray(job.shifts) ? job.shifts : [];
      for (const shift of shifts) {
        const hm = parseStartTimeToHoursMinutes(shift.timeRange);
        if (!hm) continue;
        const shiftStart = new Date(
          cursor.getFullYear(),
          cursor.getMonth(),
          cursor.getDate(),
          hm[0],
          hm[1],
          0,
          0
        );
        const triggerMs = shiftStart.getTime() - 3 * 60 * 60 * 1000;
        if (triggerMs > nowMs + 60_000) {
          pendingTriggers.push({
            triggerDate: new Date(triggerMs),
            title: `Sắp đến giờ làm: ${job.jobName}`,
            body: `${shift.shiftName} (${shift.timeRange}) bắt đầu sau 3 tiếng.`,
          });
        }
      }
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  pendingTriggers.sort(
    (a, b) => a.triggerDate.getTime() - b.triggerDate.getTime()
  );
  return pendingTriggers;
}

let reminderSyncGeneration = 0;

/**
 * Schedules real local device notifications 3 hours before upcoming shifts
 * (native Android/iOS). Uses a generation token so rapid consecutive calls
 * never interleave and create duplicate notifications.
 */
export async function syncShiftReminders(
  jobs: Job[],
  enabled: boolean
): Promise<number> {
  if (Platform.OS === 'web') return 0;

  const gen = ++reminderSyncGeneration;

  try {
    // Cancel only shift reminders (preserve any user-scheduled payment reminders)
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      const kind = (item.content?.data as { kind?: string } | undefined)?.kind;
      if (kind !== 'payment-reminder') {
        await Notifications.cancelScheduledNotificationAsync(
          item.identifier
        ).catch(() => {});
      }
    }
    if (gen !== reminderSyncGeneration) return 0;
    if (!enabled) return 0;

    const perms = await Notifications.getPermissionsAsync();
    if (gen !== reminderSyncGeneration || !perms.granted) return 0;

    await ensureAndroidChannel();
    if (gen !== reminderSyncGeneration) return 0;

    const pendingTriggers = collectUpcomingShiftTriggers(jobs);

    // Cap to the next 20 reminders to stay well within Android/iOS OS limits
    const slice = pendingTriggers.slice(0, 20);
    let scheduledCount = 0;
    for (const item of slice) {
      if (gen !== reminderSyncGeneration) return scheduledCount;
      try {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: item.title,
            body: item.body,
            sound: 'default',
            data: { kind: 'shift-reminder' },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: item.triggerDate,
            channelId:
              Platform.OS === 'android' ? ANDROID_CHANNEL_ID : undefined,
          },
        });
        scheduledCount += 1;
      } catch {
        // Skip single invalid trigger without aborting remaining reminders
      }
    }
    return scheduledCount;
  } catch {
    return 0;
  }
}

/**
 * Schedules a one-off local payment reminder notification for a specific job
 * (fires in 2 hours on Native so the user is reminded to follow up on salary).
 */
export async function scheduleJobPaymentReminder(
  jobName: string,
  amountFormatted: string
): Promise<'scheduled' | 'denied' | 'unsupported'> {
  if (Platform.OS === 'web') return 'unsupported';
  const perm = await requestNotificationPermission();
  if (perm !== 'granted') return 'denied';

  try {
    await ensureAndroidChannel();
    const triggerDate = new Date(Date.now() + 2 * 60 * 60 * 1000);
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Nhắc kiểm tra lương: ${jobName}`,
        body: `Khoản lương ${amountFormatted} đang chờ xác nhận thanh toán.`,
        sound: 'default',
        data: { kind: 'payment-reminder' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: triggerDate,
        channelId: Platform.OS === 'android' ? ANDROID_CHANNEL_ID : undefined,
      },
    });
    return 'scheduled';
  } catch {
    return 'denied';
  }
}

/**
 * Computes exact upcoming shift reminder count (30 minutes prior to shift start)
 * using local device time (matching `syncShiftReminders`).
 */
export function getUpcomingReminderCount(jobs: Job[]): number {
  return Math.min(20, collectUpcomingShiftTriggers(jobs).length);
}
