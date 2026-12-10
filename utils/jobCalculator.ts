import { ParsedJobPreview, Shift, ShiftName } from '../types/job';
import { getTodayIso } from './formatters';

export interface GeminiRawJobDraft {
  jobName?: string;
  startDate?: string;
  endDate?: string;
  shifts?: { shiftName?: string; timeRange?: string }[];
  payPerShift?: number;
  packageAmount?: number;
  isPackageSalary?: boolean;
  note?: string;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseIsoToUtcMs(iso: string): number | null {
  const match = ISO_DATE_RE.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utc;
}

function normalizeShiftName(name?: string): ShiftName {
  if (name === 'Ca Chiều' || name === 'Ca Tối' || name === 'Ca Sáng') {
    return name;
  }
  const lower = (name ?? '').toLowerCase();
  if (lower.includes('tối')) return 'Ca Tối';
  if (lower.includes('chiều')) return 'Ca Chiều';
  return 'Ca Sáng';
}

export function isValidIsoDate(iso: string): boolean {
  return parseIsoToUtcMs(iso) !== null;
}

export function diffInCalendarDays(startIso: string, endIso: string): number {
  const startUtc = parseIsoToUtcMs(startIso);
  const endUtc = parseIsoToUtcMs(endIso);
  if (startUtc === null || endUtc === null) return 0;
  return Math.round((endUtc - startUtc) / (1000 * 60 * 60 * 24));
}

export function calculateTotalDays(startIso: string, endIso: string): number {
  const diff = diffInCalendarDays(startIso, endIso);
  return diff < 0 ? 1 : diff + 1;
}

/**
 * Shared live recalculator for Create & Edit forms (DRY single source of truth).
 */
export function recalculateJobTotals<
  T extends Pick<
    ParsedJobPreview,
    | 'startDate'
    | 'endDate'
    | 'shifts'
    | 'payPerShift'
    | 'isPackageSalary'
    | 'totalDays'
    | 'dailyTotal'
    | 'grandTotal'
  > & { packageAmount?: number },
>(draft: T): T {
  const totalDays = calculateTotalDays(draft.startDate, draft.endDate);
  const shiftCount = Math.max(1, draft.shifts.length);

  if (draft.isPackageSalary) {
    const grandTotal = Math.max(0, Math.round(draft.grandTotal));
    const dailyTotal = Math.round(grandTotal / totalDays);
    return {
      ...draft,
      totalDays,
      payPerShift: 0,
      packageAmount: grandTotal,
      dailyTotal,
      grandTotal,
    };
  }

  const payPerShift = Math.max(0, Math.round(draft.payPerShift));
  const dailyTotal = payPerShift * shiftCount;
  const grandTotal = dailyTotal * totalDays;
  return {
    ...draft,
    totalDays,
    payPerShift,
    packageAmount: 0,
    dailyTotal,
    grandTotal,
  };
}

/**
 * Returns the next logical default shift not yet present in `existingShifts`.
 */
export function getNextDefaultShift(existingShifts: Shift[]): Shift {
  const existing = new Set(existingShifts.map((s) => s.shiftName));
  if (!existing.has('Ca Sáng')) {
    return { shiftName: 'Ca Sáng', timeRange: '07:00 - 11:00' };
  }
  if (!existing.has('Ca Chiều')) {
    return { shiftName: 'Ca Chiều', timeRange: '15:00 - 21:00' };
  }
  return { shiftName: 'Ca Tối', timeRange: '18:00 - 22:00' };
}

/**
 * Deterministic TypeScript port of Rust `calculator.rs`.
 * Guarantees exact calendar day counts and integer VND salary totals
 * regardless of LLM arithmetic mistakes.
 */
export function buildVerifiedJob(
  raw: GeminiRawJobDraft,
  fallbackDateIso: string = getTodayIso()
): ParsedJobPreview {
  const safeFallback =
    parseIsoToUtcMs(fallbackDateIso) !== null ? fallbackDateIso : getTodayIso();

  const rawStart = (raw.startDate ?? '').trim();
  const startDate = parseIsoToUtcMs(rawStart) !== null ? rawStart : safeFallback;

  const rawEnd = (raw.endDate ?? '').trim();
  const parsedEnd = parseIsoToUtcMs(rawEnd) !== null ? rawEnd : startDate;

  // Guard against inverted dates: clamp endDate = startDate
  const endDate = parsedEnd < startDate ? startDate : parsedEnd;

  const totalDays = Math.max(1, diffInCalendarDays(startDate, endDate) + 1);

  const normalizedShifts: Shift[] = Array.isArray(raw.shifts)
    ? raw.shifts
        .filter((s) => s && (s.shiftName || s.timeRange))
        .map((s) => ({
          shiftName: normalizeShiftName(s.shiftName),
          timeRange: (s.timeRange ?? '').trim() || '07:00 - 11:00',
        }))
    : [];

  if (normalizedShifts.length === 0) {
    normalizedShifts.push({
      shiftName: 'Ca Sáng',
      timeRange: '07:00 - 11:00',
    });
  }

  const isPackageSalary = Boolean(raw.isPackageSalary);
  const shiftCount = normalizedShifts.length;
  const rawPayPerShift = Math.max(0, Math.round(Number(raw.payPerShift) || 0));
  const rawPackageAmount = Math.max(
    0,
    Math.round(Number(raw.packageAmount) || 0)
  );

  let payPerShift: number;
  let packageAmount: number;
  let dailyTotal: number;
  let grandTotal: number;

  if (isPackageSalary) {
    packageAmount = rawPackageAmount > 0 ? rawPackageAmount : rawPayPerShift;
    payPerShift = 0;
    grandTotal = packageAmount;
    dailyTotal = Math.round(grandTotal / totalDays);
  } else {
    payPerShift = rawPayPerShift;
    packageAmount = 0;
    dailyTotal = payPerShift * shiftCount;
    grandTotal = dailyTotal * totalDays;
  }

  return {
    jobName: (raw.jobName ?? '').trim() || 'Công việc mới',
    startDate,
    endDate,
    shifts: normalizedShifts,
    payPerShift,
    packageAmount,
    totalDays,
    dailyTotal,
    grandTotal,
    isPackageSalary,
    status: 'UNPAID',
    note: (raw.note ?? '').trim(),
  };
}
