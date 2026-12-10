import {
  ExistingJobSummary,
  Job,
  MultimodalImageInput,
  ParsedJobDraft,
  ParsedJobPreview,
  SalaryStatus,
  Shift,
  ShiftName,
} from '../types/job';
import { getTodayIso, shiftDateIso } from '../utils/formatters';
import { calculateTotalDays, isValidIsoDate } from '../utils/jobCalculator';

export type { ExistingJobSummary, MultimodalImageInput, ParsedJobDraft };

// 500 RPD / 15 RPM quota-optimized Flash-Lite models ONLY (never 20 RPD Flash tiers)
export const PRIMARY_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

export interface GeminiParseOptions {
  currentDate?: string;
  existingJobs?: Job[];
  image?: MultimodalImageInput | null;
  preferredRole?: string | null;
  signal?: AbortSignal;
}

export interface GeminiParseResponse {
  draft: ParsedJobDraft;
  modelUsed: string;
  source: 'gemini' | 'offline';
}

interface GeminiApiResponse {
  candidates?: {
    content?: {
      parts?: {
        text?: string;
      }[];
    };
  }[];
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

export function getGeminiApiKey(): string {
  const key = process.env.EXPO_PUBLIC_GEMINI_API_KEY?.trim() || '';
  if (!key || key === 'your_gemini_api_key_here') return '';
  return key;
}

export function hasGeminiApiKey(): boolean {
  return getGeminiApiKey().length > 0;
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: {
      type: 'STRING',
      description:
        'Tên công việc viết hoa chữ cái đầu gọn gàng (ví dụ: Phục vụ tiệc cưới, Kho đóng gói, PB kênh chợ).',
    },
    location: {
      type: 'STRING',
      description:
        'Địa điểm làm việc trích xuất được (ví dụ: Thủ Dầu Một, Bình Dương; Q1; Kho Tân Bình) hoặc chuỗi rỗng "".',
    },
    workDate: {
      type: 'STRING',
      description: 'Ngày bắt đầu làm việc chuẩn YYYY-MM-DD.',
    },
    endDate: {
      type: 'STRING',
      description:
        'Ngày kết thúc chuẩn YYYY-MM-DD. Nếu làm 1 ngày thì endDate === workDate.',
    },
    shiftTime: {
      type: 'STRING',
      description: 'Khung giờ ca chính chuẩn 24h "HH:mm - HH:mm" (ví dụ: "18:00 - 22:00").',
    },
    shifts: {
      type: 'ARRAY',
      description: 'Danh sách các ca làm trong 1 ngày (ít nhất 1 ca).',
      items: {
        type: 'OBJECT',
        properties: {
          shiftName: {
            type: 'STRING',
            enum: ['Ca Sáng', 'Ca Chiều', 'Ca Tối'],
          },
          timeRange: {
            type: 'STRING',
            description: 'Khung giờ chuẩn 24h "HH:mm - HH:mm".',
          },
        },
        required: ['shiftName', 'timeRange'],
      },
    },
    hours: {
      type: 'NUMBER',
      description: 'Số giờ làm việc của 1 ca (ví dụ: 4, 4.5, 8).',
    },
    hourlyRate: {
      type: 'INTEGER',
      description:
        'Mức lương theo giờ đơn vị VNĐ (ví dụ: 35000). Đặt 0 nếu trả lương cố định theo ca/ngày hoặc trọn gói.',
    },
    baseSalary: {
      type: 'INTEGER',
      description:
        'Lương cơ bản 1 ca (hoặc cả đợt nếu trọn gói) đơn vị VNĐ. Nếu hourlyRate > 0 và hours > 0 thì baseSalary = Math.round(hourlyRate * hours).',
    },
    bonus: {
      type: 'INTEGER',
      description:
        'Tổng tiền thưởng/tip/phụ cấp/OT trừ đi tiền phạt/khấu trừ (VNĐ, số nguyên, có thể âm nếu chỉ bị phạt). Mặc định 0.',
    },
    totalSalary: {
      type: 'INTEGER',
      description: 'Tổng lương 1 ca (hoặc trọn gói) = baseSalary + bonus (VNĐ).',
    },
    isPackageSalary: {
      type: 'BOOLEAN',
      description:
        'Chỉ true khi người dùng ghi rõ "trọn gói" hoặc "lương cứng cả đợt" cho nhiều ngày.',
    },
    paymentStatus: {
      type: 'STRING',
      enum: ['PAID', 'UNPAID'],
      description:
        'PAID nếu đã nhận tiền/đã chuyển khoản/trả lương luôn; ngược lại mặc định UNPAID.',
    },
    notes: {
      type: 'STRING',
      description:
        'Ghi chú ngắn gọn: chi tiết thưởng/phạt, đồng phục, người liên hệ, yêu cầu thêm. Chuỗi rỗng "" nếu không có.',
    },
  },
  required: [
    'title',
    'location',
    'workDate',
    'endDate',
    'shiftTime',
    'shifts',
    'hours',
    'hourlyRate',
    'baseSalary',
    'bonus',
    'totalSalary',
    'isPackageSalary',
    'paymentStatus',
    'notes',
  ],
};

const VN_WEEKDAYS = [
  'Chủ Nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
];

function formatDateWithWeekday(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return isoDate;
  }
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const weekday = VN_WEEKDAYS[d.getUTCDay()] ?? '';
  return `${weekday}, ${isoDate}`;
}

function extractLocationFromNote(note: string): string {
  const match = note.match(/Địa điểm:\s*([^•|\n]+)/i);
  return match ? match[1].trim() : '';
}

function extractHourlyRateFromNote(note: string): number {
  const match = note.match(/(\d+(?:[.,]\d+)?)\s*(?:k|nghìn|\.000đ?)\s*\/\s*(?:h|giờ|tiếng)/i);
  if (!match) return 0;
  const raw = match[1].replace(',', '.');
  const num = Number(raw);
  if (!Number.isFinite(num)) return 0;
  return num < 1000 ? Math.round(num * 1000) : Math.round(num);
}

/**
 * Builds a compact summary of recent/frequent jobs for Context-Aware Job Linking.
 */
export function buildExistingJobsContext(jobs: Job[], limit = 8): ExistingJobSummary[] {
  const seen = new Set<string>();
  const summaries: ExistingJobSummary[] = [];

  const sorted = [...jobs].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  for (const job of sorted) {
    const key = job.jobName.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);

    summaries.push({
      title: job.jobName.trim(),
      location: extractLocationFromNote(job.note || ''),
      hourlyRate: extractHourlyRateFromNote(job.note || ''),
      payPerShift: job.payPerShift || 0,
      defaultShiftTime: job.shifts?.[0]?.timeRange || '07:00 - 11:30',
    });

    if (summaries.length >= limit) break;
  }

  return summaries;
}

const MAX_CACHE_ENTRIES = 20;
const parseResultCache = new Map<string, GeminiParseResponse>();

const PAST_JOB_REF_RE =
  /chỗ cũ|cho cu|quán cũ|quan cu|kho cũ|kho cu|như cũ|nhu cu|làm lại|lam lai|lần trước|lan truoc|tuần trước|tuan truoc|hôm qua|hom qua/i;

function buildVietnameseSystemInstruction(
  currentDate: string,
  existingJobsContext: ExistingJobSummary[]
): string {
  const todayLabel = formatDateWithWeekday(currentDate);
  const year = currentDate.slice(0, 4);
  const ctxBlock =
    existingJobsContext.length > 0
      ? `\nJob gần đây: ${JSON.stringify(existingJobsContext)}`
      : '';

  return `Trích xuất lịch làm việc & lương tiếng Việt ra JSON chuẩn. Hôm nay: ${todayLabel} (${currentDate}).${ctxBlock}

QUY TẮC:
1. Đọc cả văn bản lẫn ảnh chụp màn hình bài tuyển dụng Facebook/Zalo (PG/PB/Sup/Leader/Sampling/Acti). Bỏ qua thanh trạng thái điện thoại (giờ trên cùng màn hình), nút Like/Comment/Reply và bình luận bên dưới bài đăng. Nếu nhắc "chỗ cũ/quán cũ/làm lại" thì kế thừa từ Job gần đây nếu có.
2. Lương (VNĐ, số nguyên):
   - Viết tắt không có chữ "k" trong tin tuyển dụng (VD "Lương : 400", "Lương : 650"): số từ 100..999 hiểu là nghìn đồng (400 -> 400000, 650 -> 650000).
   - Theo giờ ("35k/h", "35k/tiếng"): hourlyRate=35000, baseSalary=hourlyRate*hours, isPackageSalary=false.
   - Theo ca (ghi rõ "/ca" hoặc chỉ có 1 ca/ngày): hourlyRate=0, baseSalary=lương 1 ca, isPackageSalary=false. VD "2 ca 180k/ca tổng 360k" -> baseSalary=180000, totalSalary=180000, isPackageSalary=false.
   - Theo ngày với ca gãy / 2 ca trở lên (VD "PG/PB: 540k/ngày" gồm ca sáng 7h-11h30 + ca chiều 14h-18h, "Cost: 320k/ 1 Ngày + KPI" gồm 08h-12h, 13h-17h): tính số ngày totalDays từ workDate..endDate, đặt isPackageSalary=true, baseSalary=lươngNgày*totalDays, totalSalary=lươngNgày*totalDays (tuyệt đối KHÔNG nhân theo số ca).
   - Bảng chốt công / gộp nhiều ca không có "/ca" (VD "20/11: 7h-13h 5h-22h: 380k", "Training: 50k", "Tổng 430k") hoặc có thưởng/training/phạt 1 lần: isPackageSalary=true, baseSalary=380000, bonus=50000, totalSalary=430000.
   - Nếu bài đăng có nhiều vị trí/mức lương (VD Sup 600k & PG/PB 540k; PB 550k & Leader 800k): chọn mức PG/PB (hoặc mức đầu tiên) làm lương chính, và ghi đầy đủ các mức vị trí khác vào notes để người dùng tự chỉnh.
3. Ca & giờ: chuẩn "HH:mm - HH:mm". Hỗ trợ "16h - 22g" -> "16:00 - 22:00", "17h - 1g (sáng)" -> "17:00 - 01:00", "7H30 - 22H" -> "07:30 - 22:00". Ca 2 viết 12h (VD "5h-22h", "2h-18h", giờ đầu 1..11 mà giờ cuối >=13 hoặc sau ca sáng) -> cộng 12 ("17:00 - 22:00", "14:00 - 18:00"). Không có giờ: sáng "07:00 - 11:30", chiều "13:00 - 17:30", tối "18:00 - 22:00", đêm "22:00 - 06:00". shiftName theo giờ đầu: 5-11->"Ca Sáng", 12-17->"Ca Chiều", khác->"Ca Tối".
4. Ngày: YYYY-MM-DD (DD/MM dùng năm ${year}; làm 1 ngày thì endDate=workDate). Nhiều ngày liên tiếp/liệt kê (VD "Ngày 02, 03, 04/12... Ngày 05/12... Ngày 06/12", "13/12 ---> 19/12", "30 - 31/12"): lấy ngày đầu làm workDate, ngày cuối làm endDate. Trạng thái: "đã nhận/đã ck/đã thanh toán"->"PAID", mặc định "UNPAID".
5. Ghi chú (notes): tóm gọn địa điểm/khu vực, SĐT/Zalo liên hệ, mô tả ngắn (sampling/acti/+KPI) và các mức lương/ca khác nếu có.

VÍ DỤ:
- "PG/PB: 540k/ngày (ca gãy), Sup: 600k/ngày. Ca sáng: 7h-11h30, Ca chiều: 14h-18h. Ngày 02,03,04/12 Q5/Q10/Q3, 05/12 Phú Nhuận, 06/12 Bình Thạnh. LH Thanh 0339001263" -> title="PG/PB Sampling", location="Q5, Q10, Q3, Phú Nhuận, Bình Thạnh", workDate="${year}-12-02", endDate="${year}-12-06", shifts=[{"shiftName":"Ca Sáng","timeRange":"07:00 - 11:30"},{"shiftName":"Ca Chiều","timeRange":"14:00 - 18:00"}], baseSalary=2700000, totalSalary=2700000, isPackageSalary=true, notes="PG/PB: 540k/ngày • Sup: 600k/ngày • Khu vực: Q5, Q10, Q3, Phú Nhuận, Bình Thạnh • LH Thanh 0339001263".
- "Tiger Phố Đi Bộ Ngày 30-31/12 16h-22g Lương 400" -> title="PG Tiger Phố Đi Bộ", location="Phố Đi Bộ", workDate="${year}-12-30", endDate="${year}-12-31", shifts=[{"shiftName":"Ca Chiều","timeRange":"16:00 - 22:00"}], baseSalary=400000, totalSalary=400000, isPackageSalary=false, notes="Lương 400k/ca".
- "Tranning: 50k\\n20/11: 7h-13h 5h-22h: 380k (1h OT)\\nTổng: 430k\\nSTK: 979797 (TCB)" -> title="Ca làm & Training", workDate="${year}-11-20", endDate="${year}-11-20", shifts=[{"shiftName":"Ca Sáng","timeRange":"07:00 - 13:00"},{"shiftName":"Ca Chiều","timeRange":"17:00 - 22:00"}], hours=11, baseSalary=380000, bonus=50000, totalSalary=430000, isPackageSalary=true, notes="Training: 50k • Lương 2 ca: 380k (1h OT) • STK: 979797 (TCB)".`;
}

function classifyShiftName(startHour: number): ShiftName {
  if (startHour >= 5 && startHour < 12) return 'Ca Sáng';
  if (startHour >= 12 && startHour < 18) return 'Ca Chiều';
  return 'Ca Tối';
}

function parseHoursFromTimeRange(timeRange: string): number {
  const m = timeRange.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
  if (!m) return 0;
  const startMin = Number(m[1]) * 60 + Number(m[2]);
  let endMin = Number(m[3]) * 60 + Number(m[4]);
  if (endMin <= startMin) endMin += 24 * 60;
  return Math.round(((endMin - startMin) / 60) * 100) / 100;
}

function normalizeDraftMath(raw: Partial<ParsedJobDraft>, currentDate: string): ParsedJobDraft {
  const safeStart =
    raw.workDate && isValidIsoDate(raw.workDate) ? raw.workDate.trim() : currentDate;
  const safeEndCandidate =
    raw.endDate && isValidIsoDate(raw.endDate) ? raw.endDate.trim() : safeStart;
  const safeEnd = safeEndCandidate < safeStart ? safeStart : safeEndCandidate;

  const shiftTime = (raw.shiftTime || '').trim() || '07:00 - 11:30';
  const shifts: { shiftName: ShiftName; timeRange: string }[] =
    Array.isArray(raw.shifts) && raw.shifts.length > 0
      ? raw.shifts.map((s) => {
          const tr = (s.timeRange || shiftTime).trim();
          const startH = Number(tr.split(':')[0]);
          const validName: ShiftName =
            s.shiftName === 'Ca Sáng' ||
            s.shiftName === 'Ca Chiều' ||
            s.shiftName === 'Ca Tối'
              ? s.shiftName
              : classifyShiftName(Number.isFinite(startH) ? startH : 7);
          return { shiftName: validName, timeRange: tr };
        })
      : [
          {
            shiftName: classifyShiftName(Number(shiftTime.split(':')[0]) || 7),
            timeRange: shiftTime,
          },
        ];

  const derivedHours = parseHoursFromTimeRange(shifts[0].timeRange);
  const hours =
    typeof raw.hours === 'number' && raw.hours > 0
      ? Math.round(raw.hours * 100) / 100
      : derivedHours > 0
        ? derivedHours
        : 4;

  const rawHourlyRate = Math.max(0, Math.round(Number(raw.hourlyRate) || 0));
  let baseSalary = Math.max(0, Math.round(Number(raw.baseSalary) || 0));
  // Guard against LLM back-calculating a non-round hourlyRate (e.g. 380000 / 11 = 34545)
  const hourlyRate =
    baseSalary > 0 && rawHourlyRate > 0 && rawHourlyRate % 500 !== 0
      ? 0
      : rawHourlyRate;
  const bonus = Math.round(Number(raw.bonus) || 0);
  const isPackageSalary = Boolean(raw.isPackageSalary);

  if (baseSalary === 0 && hourlyRate > 0 && hours > 0) {
    baseSalary = Math.round(hourlyRate * hours);
  } else if (baseSalary === 0 && typeof raw.totalSalary === 'number' && raw.totalSalary > 0) {
    baseSalary = Math.max(0, Math.round(raw.totalSalary - bonus));
  }

  const totalSalary = Math.max(0, baseSalary + bonus);

  return {
    title: (raw.title || '').trim() || 'Công việc mới',
    location: (raw.location || '').trim(),
    workDate: safeStart,
    endDate: safeEnd,
    shiftTime: shifts[0].timeRange,
    shifts,
    hours,
    hourlyRate,
    baseSalary,
    bonus,
    totalSalary,
    isPackageSalary,
    paymentStatus: raw.paymentStatus === 'PAID' ? 'PAID' : 'UNPAID',
    notes: (raw.notes || '').trim(),
  };
}

/**
 * Converts a structured `ParsedJobDraft` into the app's `ParsedJobPreview` schema
 * with guaranteed deterministic VND arithmetic.
 */
export function mapParsedDraftToJobPreview(
  draft: ParsedJobDraft,
  fallbackDateIso: string = getTodayIso()
): ParsedJobPreview {
  const normalized = normalizeDraftMath(draft, fallbackDateIso);
  const totalDays = calculateTotalDays(normalized.workDate, normalized.endDate);
  const shifts: Shift[] = normalized.shifts;
  const shiftCount = Math.max(1, shifts.length);

  let payPerShift = 0;
  let packageAmount = 0;
  let dailyTotal = 0;
  let grandTotal = 0;

  // Safety guard in mapParsedDraftToJobPreview:
  // If a job has multiple shifts AND a one-time bonus (e.g. Training 50k),
  // treat totalSalary as a package/lump-sum total so recalculateJobTotals
  // NEVER multiplies the bonus or combined daily pay by shiftCount!
  const effectiveIsPackage =
    normalized.isPackageSalary ||
    (shiftCount > 1 && normalized.bonus !== 0);

  if (effectiveIsPackage) {
    packageAmount = normalized.totalSalary;
    payPerShift = 0;
    grandTotal = packageAmount;
    dailyTotal = Math.round(grandTotal / totalDays);
  } else {
    payPerShift = normalized.totalSalary;
    packageAmount = 0;
    dailyTotal = payPerShift * shiftCount;
    grandTotal = dailyTotal * totalDays;
  }

  const noteParts: string[] = [];
  if (normalized.location) {
    noteParts.push(`Địa điểm: ${normalized.location}`);
  }
  if (normalized.hourlyRate > 0) {
    noteParts.push(
      `${normalized.hourlyRate.toLocaleString('vi-VN')}đ/h × ${normalized.hours}h`
    );
  }
  if (normalized.bonus !== 0) {
    const sign = normalized.bonus > 0 ? '+' : '';
    noteParts.push(
      `Thưởng/Phạt: ${sign}${normalized.bonus.toLocaleString('vi-VN')}đ`
    );
  }
  if (normalized.notes) {
    noteParts.push(normalized.notes);
  }

  return {
    jobName: normalized.title,
    startDate: normalized.workDate,
    endDate: normalized.endDate,
    shifts,
    payPerShift,
    packageAmount,
    totalDays,
    dailyTotal,
    grandTotal,
    isPackageSalary: effectiveIsPackage,
    status: normalized.paymentStatus,
    note: noteParts.join(' • '),
  };
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  return shiftDateIso(isoDate, deltaDays);
}

function parseVnAmount(rawNum: string, unit?: string): number {
  const normalized = rawNum.replace(',', '.');
  const u = (unit || '').toLowerCase();
  if (u === 'tr' || u === 'triệu' || u === 'm') {
    return Math.round(Number(normalized) * 1_000_000);
  }
  if (u === 'k' || u === 'nghìn' || u === 'ngàn') {
    return Math.round(Number(normalized) * 1_000);
  }
  const val = Number(normalized);
  if (!Number.isFinite(val)) return 0;
  return val < 1000 ? Math.round(val * 1000) : Math.round(val);
}

/**
 * Lightweight local deterministic fallback parser for completely offline usage.
 * Extracts Vietnamese currency slang, time ranges, duration, relative dates,
 * payment status, and links to recent jobs when offline.
 */
export function parseJobLocallyFallback(
  userText: string,
  currentDate: string = getTodayIso(),
  existingJobs: Job[] = []
): ParsedJobDraft {
  const text = userText.trim();
  const lower = text.toLowerCase();
  const contextJobs = buildExistingJobsContext(existingJobs);

  // 1. Resolve relative or explicit dates
  let workDate = currentDate;
  let endDate = currentDate;
  const year = Number(currentDate.split('-')[0]) || new Date().getFullYear();

  const dateRangeMatch = text.match(/(\d{1,2})\/(\d{1,2})\s*(?:đến|-|->|tới)\s*(\d{1,2})\/(\d{1,2})/i);
  const shortDateRangeMatch = text.match(/(\d{1,2})\s*(?:-|đến|tới)\s*(\d{1,2})\/(\d{1,2})/i);
  if (dateRangeMatch) {
    workDate = `${year}-${String(Number(dateRangeMatch[2])).padStart(2, '0')}-${String(Number(dateRangeMatch[1])).padStart(2, '0')}`;
    endDate = `${year}-${String(Number(dateRangeMatch[4])).padStart(2, '0')}-${String(Number(dateRangeMatch[3])).padStart(2, '0')}`;
  } else if (shortDateRangeMatch) {
    const mm = String(Number(shortDateRangeMatch[3])).padStart(2, '0');
    workDate = `${year}-${mm}-${String(Number(shortDateRangeMatch[1])).padStart(2, '0')}`;
    endDate = `${year}-${mm}-${String(Number(shortDateRangeMatch[2])).padStart(2, '0')}`;
  } else {
    const singleDateMatch = text.match(/(\d{1,2})\/(\d{1,2})/);
    if (singleDateMatch) {
      workDate = `${year}-${String(Number(singleDateMatch[2])).padStart(2, '0')}-${String(Number(singleDateMatch[1])).padStart(2, '0')}`;
      endDate = workDate;
    } else if (lower.includes('hôm kia') || lower.includes('hom kia')) {
      workDate = addDaysIso(currentDate, -2);
      endDate = workDate;
    } else if (lower.includes('hôm qua') || lower.includes('hom qua') || /\bhqua\b/.test(lower)) {
      workDate = addDaysIso(currentDate, -1);
      endDate = workDate;
    } else if (lower.includes('ngày mai') || lower.includes('ngay mai') || /\b(?:mai|ngmai)\b/.test(lower)) {
      workDate = addDaysIso(currentDate, 1);
      endDate = workDate;
    }
  }

  // 2. Time ranges & shifts (supports both "12h-16h" and space-separated "12h 16h")
  const shifts: { shiftName: ShiftName; timeRange: string }[] = [];
  const rangeRegex =
    /(\d{1,2})(?:h|:)(\d{2})?\s*(?:tối|chiều|đêm|sáng)?(?:\s*(?:-|đến|tới)\s*|\s+)(\d{1,2})(?:h|:)(\d{2})?\s*(tối|chiều|đêm|sáng)?/gi;
  let m: RegExpExecArray | null;
  while ((m = rangeRegex.exec(text)) !== null) {
    let sh = Number(m[1]);
    const sm = Number(m[2] || '0');
    let eh = Number(m[3]);
    const em = Number(m[4] || '0');
    const suffix = (m[5] || '').toLowerCase();
    if ((suffix === 'tối' || suffix === 'đêm') && sh < 12) sh += 12;
    if ((suffix === 'tối' || suffix === 'đêm') && eh < 12) eh += 12;
    if (suffix === 'chiều' && sh < 12) sh += 12;
    if (suffix === 'chiều' && eh < 12) eh += 12;
    // If start hour is 1..11 and end hour is >= 14 (or follows a morning shift), treat start hour as PM (e.g. "5h-22h" -> 17:00 - 22:00)
    if (sh >= 1 && sh <= 11 && eh >= 14 && (shifts.length > 0 || eh - sh > 12)) {
      sh += 12;
    }
    const tr = `${String(sh).padStart(2, '0')}:${String(sm).padStart(2, '0')} - ${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`;
    shifts.push({ shiftName: classifyShiftName(sh), timeRange: tr });
  }

  let hours = 0;
  const durationMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:tiếng|giờ|h)\s*(rưỡi)?/);
  if (durationMatch && !lower.includes('/h') && !lower.includes('/tiếng')) {
    hours = Number(durationMatch[1].replace(',', '.')) + (durationMatch[2] ? 0.5 : 0);
  } else {
    const simpleDur = lower.match(/(?:làm|thêm|ca)\s+(\d+(?:[.,]\d+)?)\s*(?:tiếng|giờ)\s*(rưỡi)?/);
    if (simpleDur) {
      hours = Number(simpleDur[1].replace(',', '.')) + (simpleDur[2] ? 0.5 : 0);
    }
  }

  if (shifts.length === 0) {
    if (lower.includes('ca đêm') || lower.includes('ca gãy')) {
      shifts.push({ shiftName: 'Ca Tối', timeRange: '22:00 - 06:00' });
      if (!hours) hours = 8;
    } else if (lower.includes('ca tối')) {
      shifts.push({ shiftName: 'Ca Tối', timeRange: '18:00 - 22:00' });
      if (!hours) hours = 4;
    } else if (lower.includes('ca chiều')) {
      shifts.push({ shiftName: 'Ca Chiều', timeRange: '13:00 - 17:30' });
      if (!hours) hours = 4.5;
    } else {
      shifts.push({ shiftName: 'Ca Sáng', timeRange: '07:00 - 11:30' });
      if (!hours) hours = 4.5;
    }
  } else if (!hours) {
    hours = parseHoursFromTimeRange(shifts[0].timeRange) || 4;
  }

  // 3. Salary, hourly rate, bonus & penalties
  let hourlyRate = 0;
  let baseSalary = 0;
  let bonus = 0;
  const hasExplicitPerShift = /\/\s*ca\b/i.test(text);
  let isPackageSalary = /trọn gói|lương cứng cả đợt|tổng\s*lương/i.test(text);

  const bonusRegex =
    /(?:thưởng|training|tranning|tip|bo|phụ cấp[^0-9]{0,15}|ot\s*\+?)[:\s]*(\d+(?:[.,]\d+)?)\s*(k|tr|triệu|nghìn)?/gi;
  let bm: RegExpExecArray | null;
  while ((bm = bonusRegex.exec(text)) !== null) {
    // Avoid matching "(Tổng 1h OT)" as 1,000 VND bonus
    const afterMatch = text.slice(bm.index + bm[0].length, bm.index + bm[0].length + 4);
    if (/^\s*(?:h|giờ|tiếng)\b/i.test(afterMatch)) continue;
    bonus += parseVnAmount(bm[1], bm[2] || 'k');
  }

  const penaltyRegex = /(?:phạt|trừ)[:\s]*(\d+(?:[.,]\d+)?)\s*(k|tr|triệu|nghìn)?/gi;
  let pm: RegExpExecArray | null;
  while ((pm = penaltyRegex.exec(text)) !== null) {
    bonus -= parseVnAmount(pm[1], pm[2] || 'k');
  }

  // Check if there is an explicit "Tổng lương: ... = 430k" or "Tổng lương: 430k"
  const explicitTotalEqMatch = text.match(
    /tổng\s*lương[^\n=]*=\s*(\d+(?:[.,]\d+)?)\s*(k|tr|triệu|m|nghìn)?/i
  );
  const explicitTotalDirectMatch = text.match(
    /tổng\s*lương[:\s]+(\d+(?:[.,]\d+)?)\s*(k|tr|triệu|m|nghìn)\b/i
  );

  const hourlyMatch = text.match(
    /(\d+(?:[.,]\d+)?)\s*(k|nghìn|ngàn)?\s*\/\s*(?:h|giờ|tiếng)/i
  );
  if (hourlyMatch) {
    hourlyRate = parseVnAmount(hourlyMatch[1], hourlyMatch[2] || 'k');
  } else if (explicitTotalEqMatch) {
    const finalTotal = parseVnAmount(
      explicitTotalEqMatch[1],
      explicitTotalEqMatch[2] || 'k'
    );
    baseSalary = Math.max(0, finalTotal - bonus);
    isPackageSalary = true;
  } else if (explicitTotalDirectMatch) {
    const finalTotal = parseVnAmount(
      explicitTotalDirectMatch[1],
      explicitTotalDirectMatch[2] || 'k'
    );
    baseSalary = Math.max(0, finalTotal - bonus);
    isPackageSalary = true;
  } else {
    // Strip bonus/penalty phrases before looking for bare shift/day salary
    const textWithoutBonus = text
      .replace(
        /(?:thưởng|training|tranning|tip|bo|phụ cấp[^0-9]{0,15}|phạt|trừ)[:\s]*\d+(?:[.,]\d+)?\s*(?:k|tr|triệu|nghìn)?/gi,
        ' '
      )
      .replace(/tổng\s*lương[^\n]*/gi, ' ');

    const trMatch = textWithoutBonus.match(/(\d+)\s*(?:tr|triệu|m)\s*(\d)?/i);
    const shiftPayMatch = textWithoutBonus.match(
      /(\d+(?:[.,]\d+)?)\s*(k|nghìn|ngàn)?\s*\/\s*(?:ca|ngày|buổi)/i
    );
    const genericPayMatch = textWithoutBonus.match(
      /(?:lương|công|giá)[:\s]*(\d+(?:[.,]\d+)?)\s*(k|tr|triệu|m|nghìn)?/i
    );
    const bareKMatch = textWithoutBonus.match(
      /\b(\d+(?:[.,]\d+)?)\s*(k|nghìn|ngàn)\b/i
    );
    if (shiftPayMatch) {
      baseSalary = parseVnAmount(shiftPayMatch[1], shiftPayMatch[2] || 'k');
    } else if (trMatch) {
      baseSalary =
        Number(trMatch[1]) * 1_000_000 +
        (trMatch[2] ? Number(trMatch[2]) * 100_000 : 0);
    } else if (genericPayMatch) {
      baseSalary = parseVnAmount(
        genericPayMatch[1],
        genericPayMatch[2] || 'k'
      );
    } else if (bareKMatch) {
      baseSalary = parseVnAmount(bareKMatch[1], bareKMatch[2]);
    }
  }

  // If multiple shifts on a day with a single combined amount (and no "/ca") or bonus != 0, treat as package total
  if (shifts.length > 1 && (!hasExplicitPerShift || bonus !== 0)) {
    isPackageSalary = true;
  }

  // 4. Context-aware linking if referring to previous job
  let title = '';
  let location = '';
  if (/chỗ cũ|quán cũ|job cũ|làm lại/i.test(lower) && contextJobs.length > 0) {
    const linked = contextJobs[0];
    title = linked.title;
    location = linked.location;
    if (hourlyRate === 0 && baseSalary === 0) {
      if (linked.hourlyRate > 0) hourlyRate = linked.hourlyRate;
      else baseSalary = linked.payPerShift;
    }
  }

  if (!title) {
    const cleaned = text
      .split(/[,.]/)[0]
      .replace(/\b\d{1,2}\/\d{1,2}(?:\s*(?:đến|-|->|tới)\s*\d{1,2}\/\d{1,2})?/gi, ' ')
      .replace(/\bca\s+(?:sáng|chiều|tối|đêm|gãy)\b/gi, ' ')
      .replace(/\b\d{1,2}(?:h|:)\d{0,2}\b/gi, ' ')
      .replace(/\b\d+(?:[.,]\d+)?\s*(?:k|tr|triệu|m|nghìn|ngàn)(?:\/(?:h|giờ|tiếng|ca|ngày|buổi))?\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    title = cleaned.length > 2 && cleaned.length <= 45 ? cleaned : 'Công việc thời vụ';
    title = title.charAt(0).toUpperCase() + title.slice(1);
  }

  if (!location) {
    const locMatch = text.match(/(?:tại|ở|khu vực|kho)\s+([^,.\n]{2,40})/i);
    if (locMatch) location = locMatch[1].trim();
  }

  const paymentStatus: SalaryStatus =
    /đã nhận tiền|da nhan tien|đã nhận|da nhan|đã ck|da ck|chuyển khoản rồi|trả lương luôn|đã thanh toán|nhận tiền mặt rồi/i.test(lower)
      ? 'PAID'
      : 'UNPAID';

  if (hourlyRate > 0 && hours > 0) {
    baseSalary = Math.round(hourlyRate * hours);
  }

  return normalizeDraftMath(
    {
      title,
      location,
      workDate,
      endDate,
      shiftTime: shifts[0].timeRange,
      shifts,
      hours,
      hourlyRate,
      baseSalary,
      bonus,
      totalSalary: Math.max(0, baseSalary + bonus),
      isPackageSalary,
      paymentStatus,
      notes: '',
    },
    currentDate
  );
}

async function callGeminiModel(
  modelName: string,
  apiKey: string,
  systemInstruction: string,
  userText: string,
  image: MultimodalImageInput | null | undefined,
  signal?: AbortSignal,
  preferredRole?: string | null
): Promise<{ status: number; draft?: ParsedJobDraft; errorMessage?: string }> {
  const userParts: ({ text: string } | { inlineData: { mimeType: string; data: string } })[] = [];

  if (image?.base64) {
    userParts.push({
      inlineData: {
        mimeType: image.mimeType || 'image/jpeg',
        data: image.base64,
      },
    });
  }

  const roleHint = preferredRole?.trim()
    ? `[VỊ TRÍ NGƯỜI DÙNG LÀM: ${preferredRole.trim()}] BẮT BUỘC ưu tiên trích xuất đúng mức lương, khung giờ và tên công việc tương ứng với vị trí "${preferredRole.trim()}" nếu bài đăng có nhiều vị trí khác nhau.\n\n`
    : '';

  const basePrompt = userText.trim()
    ? userText.trim()
    : 'Hãy trích xuất toàn bộ thông tin công việc, ngày làm, khung giờ ca, mức lương, địa điểm và ghi chú từ hình ảnh tuyển dụng này.';

  userParts.push({ text: `${roleHint}${basePrompt}` });

  const payload = {
    systemInstruction: {
      parts: [{ text: systemInstruction }],
    },
    contents: [
      {
        role: 'user',
        parts: userParts,
      },
    ],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: image?.base64 ? 768 : 512,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    },
  };

  const endpoint = `${GEMINI_BASE_URL}/${modelName}:generateContent`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(payload),
    signal,
  });

  const data = (await response.json()) as GeminiApiResponse;
  if (!response.ok) {
    return {
      status: response.status,
      errorMessage: data.error?.message || `Gemini API error (HTTP ${response.status})`,
    };
  }

  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    return {
      status: 502,
      errorMessage: 'Gemini trả về kết quả rỗng.',
    };
  }

  const parsed = JSON.parse(rawText) as Partial<ParsedJobDraft>;
  return { status: 200, draft: parsed as ParsedJobDraft };
}

/**
 * Parses Vietnamese natural language (and optional recruitment image) using
 * `gemini-3.5-flash-lite` with automatic fallback to `gemini-3.1-flash-lite`
 * on transient 429/503 errors.
 */
export async function parseJobWithGemini(
  userText: string,
  options: GeminiParseOptions = {}
): Promise<GeminiParseResponse> {
  const currentDate = options.currentDate || getTodayIso();
  const existingJobs = options.existingJobs || [];
  const apiKey = getGeminiApiKey();

  if (!apiKey) {
    throw new Error('MISSING_GEMINI_API_KEY');
  }

  const normalizedRole = options.preferredRole?.trim() || '';

  // 0ms instant cache hit for repeated text prompts on the same day
  const cacheKey = !options.image?.base64
    ? `${currentDate}::${normalizedRole.toLowerCase()}::${userText.trim().replace(/\s+/g, ' ').toLowerCase()}`
    : null;
  if (cacheKey) {
    const cached = parseResultCache.get(cacheKey);
    if (cached) return cached;
  }

  // Only include past-job context when the text references a previous job (saves ~250 prompt tokens)
  const existingJobsContext = PAST_JOB_REF_RE.test(userText)
    ? buildExistingJobsContext(existingJobs, 4)
    : [];
  const systemInstruction = buildVietnameseSystemInstruction(
    currentDate,
    existingJobsContext
  );

  const storeCache = (res: GeminiParseResponse): GeminiParseResponse => {
    if (cacheKey) {
      if (parseResultCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = parseResultCache.keys().next().value;
        if (oldestKey) parseResultCache.delete(oldestKey);
      }
      parseResultCache.set(cacheKey, res);
    }
    return res;
  };

  // 1. Primary model: gemini-3.5-flash-lite (500 RPD / 15 RPM)
  const primaryRes = await callGeminiModel(
    PRIMARY_GEMINI_MODEL,
    apiKey,
    systemInstruction,
    userText,
    options.image,
    options.signal,
    normalizedRole || null
  );

  if (primaryRes.status === 200 && primaryRes.draft) {
    return storeCache({
      draft: normalizeDraftMath(primaryRes.draft, currentDate),
      modelUsed: PRIMARY_GEMINI_MODEL,
      source: 'gemini',
    });
  }

  // 2. Automatic fallback to gemini-3.1-flash-lite (500 RPD / 15 RPM) on transient 429 / 503
  if (primaryRes.status === 429 || primaryRes.status === 503) {
    const fallbackRes = await callGeminiModel(
      FALLBACK_GEMINI_MODEL,
      apiKey,
      systemInstruction,
      userText,
      options.image,
      options.signal,
      normalizedRole || null
    );

    if (fallbackRes.status === 200 && fallbackRes.draft) {
      return storeCache({
        draft: normalizeDraftMath(fallbackRes.draft, currentDate),
        modelUsed: FALLBACK_GEMINI_MODEL,
        source: 'gemini',
      });
    }

    throw new Error(
      `HTTP ${fallbackRes.status}: ${fallbackRes.errorMessage || 'Fallback model failed'}`
    );
  }

  throw new Error(
    `HTTP ${primaryRes.status}: ${primaryRes.errorMessage || 'Gemini request failed'}`
  );
}
