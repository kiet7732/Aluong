import { ShiftName } from '../types/job';

/**
 * Smart Vietnamese time input formatter & validator.
 * Examples:
 * - "0800"  -> "8:00"
 * - "1230"  -> "12:30"
 * - "12:30" -> "12:30"
 * - "830" (on blur) -> "8:30"
 * - "8"   (on blur) -> "8:00"
 */
export function formatTimeInput(raw: string, finalize = false): string {
  const cleaned = raw.replace(/[^\d:]/g, '');
  if (!cleaned) return '';

  // Already contains colon (e.g. "12:30", "08:00", "8:3")
  if (cleaned.includes(':')) {
    const [hPartRaw, mPartRaw = ''] = cleaned.split(':');
    const hDigits = hPartRaw.slice(0, 2);
    const mDigits = mPartRaw.slice(0, 2);

    if (!finalize) {
      return `${hDigits}:${mDigits}`;
    }

    if (!hDigits) return '';
    const h = Math.min(23, Math.max(0, Number(hDigits) || 0));
    const m = Math.min(59, Math.max(0, Number(mDigits || '0') || 0));
    return `${h}:${String(m).padStart(2, '0')}`;
  }

  // Pure digits: auto-format immediately as soon as 4 digits are typed (e.g. 0800 -> 8:00, 1230 -> 12:30)
  const digits = cleaned.slice(0, 4);
  if (digits.length === 4) {
    const h = Math.min(23, Math.max(0, Number(digits.slice(0, 2)) || 0));
    const m = Math.min(59, Math.max(0, Number(digits.slice(2, 4)) || 0));
    return `${h}:${String(m).padStart(2, '0')}`;
  }

  if (!finalize) {
    return digits;
  }

  if (digits.length === 3) {
    const h = Math.min(23, Math.max(0, Number(digits.slice(0, 1)) || 0));
    const m = Math.min(59, Math.max(0, Number(digits.slice(1, 3)) || 0));
    return `${h}:${String(m).padStart(2, '0')}`;
  }

  // 1 or 2 digits (e.g. "8" -> "8:00", "08" -> "8:00", "16" -> "16:00")
  const h = Math.min(23, Math.max(0, Number(digits) || 0));
  return `${h}:00`;
}

export function splitTimeRange(range: string): [string, string] {
  const parts = (range || '').split(/\s*-\s*/);
  return [(parts[0] ?? '').trim(), (parts[1] ?? '').trim()];
}

export function joinTimeRange(start: string, end: string): string {
  const s = start.trim();
  const e = end.trim();
  if (!s && !e) return '';
  return `${s} - ${e}`;
}

function isValidClockTime(value: string): boolean {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!m) return false;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h >= 0 && h <= 23 && min >= 0 && min <= 59;
}

export function isValidShiftTimeRange(range: string): boolean {
  const [start, end] = splitTimeRange(range);
  return isValidClockTime(start) && isValidClockTime(end);
}

export function formatClockTime(hour: number, minute: number): string {
  const h = Math.min(23, Math.max(0, Math.round(hour)));
  const m = Math.min(59, Math.max(0, Math.round(minute)));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseClockTime(
  value: string,
  fallbackHour = 7,
  fallbackMinute = 0
): { hour: number; minute: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value || '').trim());
  if (!m) {
    return { hour: fallbackHour, minute: fallbackMinute };
  }
  const hour = Math.min(23, Math.max(0, Number(m[1]) || 0));
  const minute = Math.min(59, Math.max(0, Number(m[2]) || 0));
  return { hour, minute };
}

/**
 * Infers Vietnamese shift name from the start hour of a time range:
 * - 05:00..11:59 -> Ca Sáng
 * - 12:00..17:59 -> Ca Chiều
 * - 18:00..04:59 -> Ca Tối
 */
export function inferShiftNameFromHour(startHour: number): ShiftName {
  if (startHour >= 5 && startHour < 12) return 'Ca Sáng';
  if (startHour >= 12 && startHour < 18) return 'Ca Chiều';
  return 'Ca Tối';
}

export function inferShiftNameFromTimeRange(range: string): ShiftName | null {
  const [start] = splitTimeRange(range);
  const m = /^(\d{1,2}):(\d{2})$/.exec(start);
  if (!m) return null;
  const h = Number(m[1]);
  if (!Number.isFinite(h) || h < 0 || h > 23) return null;
  return inferShiftNameFromHour(h);
}

export function formatShiftDuration(
  startHour: number,
  startMinute: number,
  endHour: number,
  endMinute: number
): string {
  const startTotal = startHour * 60 + startMinute;
  let endTotal = endHour * 60 + endMinute;
  if (endTotal <= startTotal) {
    endTotal += 24 * 60;
  }
  const diffMins = endTotal - startTotal;
  const hours = diffMins / 60;
  const formatted = Number.isInteger(hours)
    ? String(hours)
    : hours.toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
  return `${formatted} tiếng`;
}
