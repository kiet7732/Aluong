import { Shift } from '../types/job';

export function formatVnd(amount: number): string {
  const rounded = Math.round(amount);
  return `${rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')} đ`;
}

export function formatVndInput(amount: number): string {
  if (!Number.isFinite(amount)) return '';
  const rounded = Math.max(0, Math.round(amount));
  if (rounded === 0) return '';
  return rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export const formatVND = formatVnd;

export function formatVndCompact(amount: number): string {
  if (amount >= 1_000_000) {
    const tr = amount / 1_000_000;
    return `${tr % 1 === 0 ? tr.toFixed(0) : tr.toFixed(2).replace(/0$/, '')}tr`;
  }
  if (amount >= 1_000) {
    return `${Math.round(amount / 1_000)}k`;
  }
  return `${amount}đ`;
}

export const formatCompactVND = formatVndCompact;

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Shifts an ISO date (`YYYY-MM-DD`) by `deltaDays` in UTC (shared across screens,
 * AI fallback parser, and demo dataset).
 */
export function shiftDateIso(baseIso: string, deltaDays: number): string {
  const parts = baseIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return getTodayIso();
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function monthDateIso(
  baseIso: string,
  deltaMonths: number,
  day: number
): string {
  const [y, m] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1 + deltaMonths, day));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatShortDate(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
}

export function formatFullDate(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export const formatDateVN = formatFullDate;

export function formatDateRangeShort(startIso: string, endIso: string): string {
  if (startIso === endIso) return formatShortDate(startIso);
  return `${formatShortDate(startIso)} - ${formatShortDate(endIso)}`;
}

export function formatDateRangeFull(startIso: string, endIso: string): string {
  if (startIso === endIso) return formatFullDate(startIso);
  return `${formatFullDate(startIso)} – ${formatFullDate(endIso)}`;
}

export function formatShiftsSummary(shifts: Shift[]): string {
  if (!shifts.length) return 'Chưa có ca làm';
  if (shifts.length === 1) {
    return `${shifts[0].shiftName} (${shifts[0].timeRange})`;
  }
  const names = shifts.map((s) => s.shiftName.replace('Ca ', '')).join(', ');
  const firstStart = shifts[0].timeRange.split('-')[0]?.trim() ?? '';
  const lastEnd = shifts[shifts.length - 1].timeRange.split('-')[1]?.trim() ?? '';
  if (firstStart && lastEnd) {
    return `Ca ${names} (${firstStart} - ${lastEnd})`;
  }
  return `${shifts.length} ca/ngày`;
}

export function diffDaysFromToday(iso: string): number {
  const today = new Date(`${getTodayIso()}T00:00:00`);
  const target = new Date(`${iso}T00:00:00`);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function formatRelativeDays(
  startDate: string,
  endDate: string,
  todayIso: string = getTodayIso()
): string {
  const sUtc = Date.parse(`${startDate}T00:00:00Z`);
  const eUtc = Date.parse(`${endDate}T00:00:00Z`);
  const tUtc = Date.parse(`${todayIso}T00:00:00Z`);
  const daysUntilStart = Math.round((sUtc - tUtc) / 86_400_000);
  const daysUntilEnd = Math.round((eUtc - tUtc) / 86_400_000);

  if (daysUntilEnd < 0) {
    return daysUntilEnd === -1
      ? 'Hoàn thành hôm qua'
      : `Hoàn thành ${Math.abs(daysUntilEnd)} ngày trước`;
  }
  if (daysUntilStart <= 0) {
    return daysUntilEnd === 0
      ? 'Đang làm hôm nay'
      : `Đang làm • Còn ${daysUntilEnd} ngày`;
  }
  return daysUntilStart === 1
    ? 'Bắt đầu ngày mai'
    : `Bắt đầu sau ${daysUntilStart} ngày`;
}

export function getVietnameseWeekday(iso: string): string {
  const date = new Date(`${iso}T00:00:00`);
  const days = [
    'Chủ Nhật',
    'Thứ Hai',
    'Thứ Ba',
    'Thứ Tư',
    'Thứ Năm',
    'Thứ Sáu',
    'Thứ Bảy',
  ];
  return days[date.getDay()] ?? '';
}

export function isDateInRange(
  dateIso: string,
  startIso: string,
  endIso: string
): boolean {
  return dateIso >= startIso && dateIso <= endIso;
}
