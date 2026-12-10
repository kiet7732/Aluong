import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Job } from '../types/job';
import { formatFullDate, getTodayIso } from '../utils/formatters';

export interface ExportResult {
  ok: boolean;
  title: string;
  message: string;
}

/**
 * Escapes a CSV cell per RFC 4180 and neutralizes spreadsheet formula injection
 * (e.g., notes starting with `+30k` or `=SUM` won't turn into `#NAME?` in Excel).
 */
function escapeCsvCell(value: string | number | boolean | undefined): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '0';
  }
  let str = String(value ?? '').replace(/\r\n|\r|\n/g, ' ');
  if (/^[=+\-@\t]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function getSalaryModeLabel(job: Job): string {
  if (!job.isPackageSalary) return 'Theo ca';
  if (job.totalDays === 1 && job.shifts.length > 1) return 'Theo ngày';
  if (job.totalDays > 1 && job.dailyTotal * job.totalDays === job.grandTotal) {
    return 'Theo ngày';
  }
  return 'Trọn gói';
}

function formatDateForSheet(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  return formatFullDate(iso);
}

/**
 * Builds an Excel/Google Sheets-ready Vietnamese payroll CSV with:
 * - UTF-8 BOM for perfect Vietnamese diacritics in Microsoft Excel
 * - Proper numeric columns (for instant SUM/charts)
 * - Clean dd/mm/yyyy dates, shift details, salary mode, and `Ngày nhận lương`
 * - Summary totals block at the bottom (Tổng cộng / Đã nhận / Chưa nhận)
 */
export function buildJobsCsv(jobs: Job[]): string {
  const sorted = [...jobs].sort((a, b) => b.startDate.localeCompare(a.startDate));

  const headers = [
    'STT',
    'Tên công việc',
    'Từ ngày',
    'Đến ngày',
    'Số ngày',
    'Số ca/ngày',
    'Tổng số ca',
    'Chi tiết ca làm',
    'Hình thức lương',
    'Đơn giá / ca (VNĐ)',
    'Lương / ngày (VNĐ)',
    'Tổng lương (VNĐ)',
    'Trạng thái',
    'Ngày nhận lương',
    'Ghi chú',
  ];

  let totalDaysSum = 0;
  let totalShiftsSum = 0;
  let grandTotalSum = 0;
  let paidCount = 0;
  let paidSum = 0;
  let unpaidCount = 0;
  let unpaidSum = 0;

  const rows = sorted.map((j, idx) => {
    const shiftsPerDay = Math.max(1, j.shifts.length);
    const totalShifts = shiftsPerDay * Math.max(1, j.totalDays);

    totalDaysSum += j.totalDays;
    totalShiftsSum += totalShifts;
    grandTotalSum += j.grandTotal;
    if (j.status === 'PAID') {
      paidCount += 1;
      paidSum += j.grandTotal;
    } else {
      unpaidCount += 1;
      unpaidSum += j.grandTotal;
    }

    return [
      idx + 1,
      j.jobName,
      formatDateForSheet(j.startDate),
      formatDateForSheet(j.endDate),
      j.totalDays,
      shiftsPerDay,
      totalShifts,
      j.shifts.map((s) => `${s.shiftName} (${s.timeRange})`).join('; '),
      getSalaryModeLabel(j),
      j.isPackageSalary ? 0 : j.payPerShift,
      j.dailyTotal,
      j.grandTotal,
      j.status === 'PAID' ? 'Đã nhận' : 'Chưa nhận',
      j.status === 'PAID' ? formatDateForSheet(j.paidAt) : '',
      j.note || '',
    ];
  });

  // Summary block cleanly aligned to the exact same columns
  const summaryRows: (string | number)[][] = [
    [],
    [
      '',
      `TỔNG KẾT (${sorted.length} công việc)`,
      '',
      '',
      totalDaysSum,
      '',
      totalShiftsSum,
      '',
      '',
      '',
      '',
      grandTotalSum,
      '',
      '',
      '',
    ],
    [
      '',
      `Đã nhận lương (${paidCount} việc)`,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      paidSum,
      'Đã nhận',
      '',
      '',
    ],
    [
      '',
      `Chưa nhận lương (${unpaidCount} việc)`,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      unpaidSum,
      'Chưa nhận',
      '',
      '',
    ],
  ];

  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ...summaryRows.map((r) => r.map(escapeCsvCell).join(',')),
  ];

  // UTF-8 BOM ensures Microsoft Excel opens Vietnamese text without garbled characters
  return `\uFEFF${lines.join('\r\n')}`;
}

async function saveAndShareFile(
  filename: string,
  content: string,
  mimeType: string,
  uti: string,
  dialogTitle: string
): Promise<void> {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const blob = new Blob([content], { type: `${mimeType};charset=utf-8;` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return;
  }

  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  file.write(content);

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(file.uri, {
      mimeType,
      dialogTitle,
      UTI: uti,
    });
  }
}

export async function exportJobsAsCsv(jobs: Job[]): Promise<ExportResult> {
  if (jobs.length === 0) {
    return {
      ok: false,
      title: 'Chưa có dữ liệu để xuất',
      message: 'Hãy thêm ít nhất một công việc trước khi xuất báo cáo CSV.',
    };
  }

  try {
    const csv = buildJobsCsv(jobs);
    const filename = `NextStep-BaoCaoLuong-${getTodayIso()}.csv`;
    await saveAndShareFile(
      filename,
      csv,
      'text/csv',
      'public.comma-separated-values-text',
      'Lưu hoặc chia sẻ báo cáo lương (CSV)'
    );

    return {
      ok: true,
      title: 'Đã xuất báo cáo CSV',
      message: `Tệp ${filename} (${jobs.length} công việc) đã định dạng chuẩn Excel & sẵn sàng mở.`,
    };
  } catch {
    return {
      ok: false,
      title: 'Lỗi xuất file CSV',
      message: 'Không thể tạo hoặc chia sẻ tệp báo cáo. Vui lòng thử lại sau.',
    };
  }
}

export async function exportJobsAsJson(
  jobs: Job[],
  themeId: string
): Promise<ExportResult> {
  if (jobs.length === 0) {
    return {
      ok: false,
      title: 'Chưa có dữ liệu để sao lưu',
      message: 'Chưa có công việc nào để xuất bản sao lưu JSON.',
    };
  }

  try {
    const payload = {
      app: 'NextStep',
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      themeId,
      totalJobs: jobs.length,
      jobs: [...jobs].sort((a, b) => b.startDate.localeCompare(a.startDate)),
    };
    const json = JSON.stringify(payload, null, 2);
    const filename = `NextStep-SaoLuu-${getTodayIso()}.json`;

    await saveAndShareFile(
      filename,
      json,
      'application/json',
      'public.json',
      'Lưu hoặc chia sẻ bản sao lưu (JSON)'
    );

    return {
      ok: true,
      title: 'Đã xuất bản sao lưu JSON',
      message: `Tệp ${filename} gồm ${jobs.length} công việc đã sẵn sàng lưu trữ.`,
    };
  } catch {
    return {
      ok: false,
      title: 'Lỗi xuất bản sao lưu JSON',
      message: 'Không thể tạo hoặc chia sẻ bản sao lưu. Vui lòng thử lại sau.',
    };
  }
}
