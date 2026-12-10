import { ParsedJobPreview, Shift, ShiftName } from '../types/job';
import { getTodayIso } from './formatters';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function classifyShift(startHour: number): ShiftName {
  if (startHour < 12) return 'Ca Sáng';
  if (startHour < 18) return 'Ca Chiều';
  return 'Ca Tối';
}

function parseVndToken(rawNum: string, suffix?: string): number {
  const cleaned = rawNum.replace(/,/g, '.');
  const val = parseFloat(cleaned);
  if (Number.isNaN(val)) return 0;
  const s = (suffix ?? '').toLowerCase();
  if (s === 'tr' || s === 'triệu') return Math.round(val * 1_000_000);
  if (s === 'k' || val < 10_000) return Math.round(val * 1_000);
  return Math.round(val);
}

/**
 * Deterministic Offline Vietnamese Natural Language Regex Fallback Parser.
 * Handles shorthand such as:
 * "Pb kênh chợ, 25/11 đến 28/11, 2 ca từ 7h - 11h 15h - 21h, lương 180/ca tổng 360k"
 */
export function parseJobOfflineRegex(
  input: string,
  currentDateIso: string = getTodayIso()
): ParsedJobPreview {
  const text = input.trim();
  const currentYear = Number(currentDateIso.slice(0, 4)) || new Date().getFullYear();

  // 1. Job name: first comma-separated segment
  const firstSegment = text.split(',')[0]?.trim() || 'Công việc mới';
  const jobName =
    firstSegment.length > 0
      ? firstSegment.charAt(0).toUpperCase() + firstSegment.slice(1)
      : 'Công việc mới';

  // 2. Date range extraction (DD/MM or DD/MM/YYYY)
  const dateMatches = Array.from(
    text.matchAll(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/g)
  );
  let startDate = currentDateIso;
  let endDate = currentDateIso;

  if (dateMatches.length >= 1) {
    const d1 = Number(dateMatches[0][1]);
    const m1 = Number(dateMatches[0][2]);
    const y1 = dateMatches[0][3] ? Number(dateMatches[0][3]) : currentYear;
    startDate = `${y1}-${pad2(m1)}-${pad2(d1)}`;
    endDate = startDate;
  }
  if (dateMatches.length >= 2) {
    const d2 = Number(dateMatches[1][1]);
    const m2 = Number(dateMatches[1][2]);
    const y2 = dateMatches[1][3] ? Number(dateMatches[1][3]) : currentYear;
    endDate = `${y2}-${pad2(m2)}-${pad2(d2)}`;
    if (endDate < startDate) {
      endDate = startDate;
    }
  }

  const startMs = new Date(`${startDate}T00:00:00`).getTime();
  const endMs = new Date(`${endDate}T00:00:00`).getTime();
  const totalDays = Math.max(
    1,
    Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1
  );

  // 3. Shift time ranges (e.g. "7h - 11h", "15:00 - 21:00", "7h30-11h30")
  const timeMatches = Array.from(
    text.matchAll(
      /(\d{1,2})(?:h|:)(\d{2})?\s*(?:-|đến|to)\s*(\d{1,2})(?:h|:)(\d{2})?/gi
    )
  );
  const shifts: Shift[] = timeMatches.map((m) => {
    const sh = Number(m[1]);
    const sm = Number(m[2] ?? '0');
    const eh = Number(m[3]);
    const em = Number(m[4] ?? '0');
    return {
      shiftName: classifyShift(sh),
      timeRange: `${pad2(sh)}:${pad2(sm)} - ${pad2(eh)}:${pad2(em)}`,
    };
  });

  if (shifts.length === 0) {
    shifts.push({ shiftName: 'Ca Sáng', timeRange: '07:00 - 11:00' });
  }

  // 4. Salary extraction (package vs per-shift)
  const isPackageSalary = /(trọn gói|cả đợt|khoán|lương cứng)/i.test(text);
  let payPerShift = 0;
  let packageAmount = 0;

  if (isPackageSalary) {
    const pkgMatch = text.match(
      /(?:trọn gói|cả đợt|khoán|lương cứng)[^\d]*(\d+(?:[.,]\d+)?)\s*(tr|triệu|k)?/i
    );
    if (pkgMatch) {
      packageAmount = parseVndToken(pkgMatch[1], pkgMatch[2]);
    }
  } else {
    const perShiftMatch = text.match(
      /(\d+(?:[.,]\d+)?)\s*(k|tr)?\s*\/\s*ca/i
    );
    if (perShiftMatch) {
      payPerShift = parseVndToken(perShiftMatch[1], perShiftMatch[2]);
    } else {
      const genericMoney = text.match(
        /(?:lương|công)[^\d]*(\d+(?:[.,]\d+)?)\s*(tr|triệu|k)?/i
      );
      if (genericMoney) {
        payPerShift = parseVndToken(genericMoney[1], genericMoney[2]);
      }
    }
  }

  const dailyTotal = isPackageSalary
    ? Math.round(packageAmount / totalDays)
    : payPerShift * shifts.length;
  const grandTotal = isPackageSalary ? packageAmount : dailyTotal * totalDays;

  return {
    jobName,
    startDate,
    endDate,
    shifts,
    payPerShift: isPackageSalary ? 0 : payPerShift,
    packageAmount: isPackageSalary ? packageAmount : 0,
    totalDays,
    dailyTotal,
    grandTotal,
    isPackageSalary,
    status: 'UNPAID',
    note: '',
  };
}
