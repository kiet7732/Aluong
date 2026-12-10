export type ShiftName = 'Ca Sáng' | 'Ca Chiều' | 'Ca Tối';

export type SalaryStatus = 'UNPAID' | 'PAID';
export type PaymentStatus = SalaryStatus;

export type SyncStatus = 'SYNCED' | 'PENDING';

export interface Shift {
  shiftName: ShiftName;
  timeRange: string;
}

export interface Job {
  id: string;
  jobName: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  shifts: Shift[];
  payPerShift: number;
  packageAmount?: number;
  totalDays: number;
  dailyTotal: number;
  grandTotal: number;
  isPackageSalary: boolean;
  status: SalaryStatus;
  paidAt?: string; // YYYY-MM-DD date when salary was actually received
  note: string;
  imageUrl?: string;
  createdAt?: string;
  updatedAt: number; // Epoch milliseconds for Last-Write-Wins cloud sync
  version?: number; // Monotonically incrementing revision counter (clock-skew resistant)
  ownerUid?: string; // Strict account isolation tag ('LOCAL_GUEST' or Firebase uid)
  syncStatus: SyncStatus;
  isDeleted?: boolean; // Soft-delete tombstone flag for two-way cloud sync
}

export type ParsedJobPreview = Omit<
  Job,
  'id' | 'createdAt' | 'updatedAt' | 'version' | 'ownerUid' | 'syncStatus' | 'isDeleted'
>;

export interface ParsedJobDraft {
  title: string;
  location: string;
  workDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  shiftTime: string; // "HH:mm - HH:mm"
  shifts: { shiftName: ShiftName; timeRange: string }[];
  hours: number;
  hourlyRate: number;
  baseSalary: number;
  bonus: number;
  totalSalary: number;
  isPackageSalary: boolean;
  paymentStatus: SalaryStatus;
  notes: string;
}

export interface ExistingJobSummary {
  title: string;
  location: string;
  hourlyRate: number;
  payPerShift: number;
  defaultShiftTime: string;
}

export interface MultimodalImageInput {
  base64: string;
  mimeType: string;
}

export interface UserPreferences {
  themeId: 'sunrise' | 'emerald' | 'sky' | 'midnight';
  reminderEnabled: boolean;
  monthlyGoal: number;
  updatedAt?: number;
}

export interface ParseJobRequest {
  text: string;
  currentDate?: string;
}

export interface ApiErrorResponse {
  error: string;
  details?: string;
}
