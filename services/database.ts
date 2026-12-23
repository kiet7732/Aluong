import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Job, SalaryStatus, Shift, SyncStatus } from '../types/job';
import { getTodayIso } from '../utils/formatters';
import { NativeSQLiteDatabase, openNativeDatabase } from './sqliteClient';

export type StoredAuthMode = 'LOCAL' | 'CLOUD' | null;
export const LOCAL_GUEST_UID = 'LOCAL_GUEST';

const DB_NAME = 'work_salary_tracker.db';
const WEB_STORAGE_KEY = 'work_salary_jobs_v1';
const WEB_THEME_KEY = 'work_salary_theme_v1';
const SALARY_MASKED_KEY = 'work_salary_masked_v1';
const AMBIENT_EFFECTS_KEY = 'work_salary_ambient_effects_v1';
const WEB_LAST_UID_KEY = 'work_salary_last_uid_v1';
const AUTH_MODE_KEY = 'work_salary_auth_mode_v1';
const CACHED_AUTH_USER_KEY = 'work_salary_cached_auth_user_v1';
const MONTHLY_GOAL_KEY = 'work_salary_monthly_goal_v1';

export interface StoredAuthUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
}
const PREFS_UPDATED_AT_KEY = 'work_salary_prefs_updated_at_v1';
export const DEFAULT_MONTHLY_GOAL = 6_000_000;

interface JobRow {
  id: string;
  job_name: string;
  start_date: string;
  end_date: string;
  shifts_json: string;
  pay_per_shift: number;
  package_amount: number | null;
  total_days: number;
  daily_total: number;
  grand_total: number;
  is_package_salary: number;
  status: string;
  paid_at: string | null;
  note: string;
  image_url: string | null;
  created_at: string;
  updated_at: string | number;
  version: number | null;
  owner_uid: string | null;
  sync_status: string | null;
  is_deleted: number | null;
}

let dbPromise: Promise<NativeSQLiteDatabase> | null = null;

async function getDb(): Promise<NativeSQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = openNativeDatabase(DB_NAME);
  }
  return dbPromise;
}

function generateId(): string {
  return `job_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function parseUpdatedAt(raw: string | number | undefined): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 0) return asNum;
    const parsed = Date.parse(raw);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Date.now();
}

function normalizeJobRecord(job: Partial<Job> & { id: string }): Job {
  return {
    id: job.id,
    jobName: job.jobName ?? '',
    startDate: job.startDate ?? '',
    endDate: job.endDate ?? '',
    shifts: Array.isArray(job.shifts) ? job.shifts : [],
    payPerShift: job.payPerShift ?? 0,
    packageAmount: job.packageAmount ?? (job.isPackageSalary ? job.grandTotal ?? 0 : 0),
    totalDays: job.totalDays ?? 1,
    dailyTotal: job.dailyTotal ?? 0,
    grandTotal: job.grandTotal ?? 0,
    isPackageSalary: Boolean(job.isPackageSalary),
    status: job.status === 'PAID' ? 'PAID' : 'UNPAID',
    paidAt: job.status === 'PAID' ? job.paidAt || undefined : undefined,
    note: job.note ?? '',
    imageUrl: job.imageUrl,
    createdAt: job.createdAt ?? new Date().toISOString(),
    updatedAt: parseUpdatedAt(job.updatedAt),
    version:
      typeof job.version === 'number' && job.version > 0
        ? Math.round(job.version)
        : 1,
    ownerUid: job.ownerUid?.trim() || LOCAL_GUEST_UID,
    syncStatus: job.syncStatus === 'SYNCED' ? 'SYNCED' : 'PENDING',
    isDeleted: Boolean(job.isDeleted),
  };
}

// --- Web localStorage helpers ---
function readWebJobs(): Job[] {
  if (typeof globalThis.localStorage === 'undefined') return [];
  try {
    const raw = globalThis.localStorage.getItem(WEB_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as (Partial<Job> & { id: string })[];
    return Array.isArray(parsed) ? parsed.map(normalizeJobRecord) : [];
  } catch {
    return [];
  }
}

function writeWebJobs(jobs: Job[]): void {
  if (typeof globalThis.localStorage === 'undefined') return;
  try {
    globalThis.localStorage.setItem(WEB_STORAGE_KEY, JSON.stringify(jobs));
  } catch {
    // Ignore storage quota errors in private browsing mode
  }
}

function sortJobsDesc(jobs: Job[]): Job[] {
  return [...jobs].sort((a, b) => {
    const dateCmp = b.startDate.localeCompare(a.startDate);
    if (dateCmp !== 0) return dateCmp;
    return b.updatedAt - a.updatedAt;
  });
}

function mapRowToJob(row: JobRow): Job {
  let parsedShifts: Shift[] = [];
  try {
    const raw = JSON.parse(row.shifts_json) as unknown;
    if (Array.isArray(raw)) {
      parsedShifts = raw
        .filter((s): s is Partial<Shift> => Boolean(s && typeof s === 'object'))
        .map((s) => ({
          shiftName:
            s.shiftName === 'Ca Sáng' ||
            s.shiftName === 'Ca Chiều' ||
            s.shiftName === 'Ca Tối'
              ? s.shiftName
              : 'Ca Sáng',
          timeRange:
            typeof s.timeRange === 'string' && s.timeRange.trim().length > 0
              ? s.timeRange.trim()
              : '07:00 - 11:00',
        }));
    }
  } catch {
    parsedShifts = [];
  }
  if (parsedShifts.length === 0) {
    parsedShifts = [{ shiftName: 'Ca Sáng', timeRange: '07:00 - 11:00' }];
  }

  return {
    id: row.id,
    jobName: row.job_name,
    startDate: row.start_date,
    endDate: row.end_date,
    shifts: parsedShifts,
    payPerShift: row.pay_per_shift,
    packageAmount:
      typeof row.package_amount === 'number'
        ? row.package_amount
        : row.is_package_salary === 1
          ? row.grand_total
          : 0,
    totalDays: row.total_days,
    dailyTotal: row.daily_total,
    grandTotal: row.grand_total,
    isPackageSalary: row.is_package_salary === 1,
    status: row.status === 'PAID' ? 'PAID' : 'UNPAID',
    paidAt: row.status === 'PAID' ? (row.paid_at ?? undefined) : undefined,
    note: row.note,
    imageUrl: row.image_url ?? undefined,
    createdAt: row.created_at,
    updatedAt: parseUpdatedAt(row.updated_at),
    version:
      typeof row.version === 'number' && row.version > 0 ? row.version : 1,
    ownerUid: row.owner_uid?.trim() || LOCAL_GUEST_UID,
    syncStatus: row.sync_status === 'SYNCED' ? 'SYNCED' : 'PENDING',
    isDeleted: row.is_deleted === 1,
  };
}

const DB_SCHEMA_VERSION = 3;

export async function initDatabase(): Promise<void> {
  if (Platform.OS === 'web') {
    return;
  }

  const db = await getDb();

  // Fast-path: skip all DDL/migrations in ~1ms once schema is already at latest version
  const verRow = await db.getFirstAsync<{ user_version: number }>(
    'PRAGMA user_version'
  );
  if ((verRow?.user_version ?? 0) >= DB_SCHEMA_VERSION) {
    return;
  }

  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY NOT NULL,
      job_name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      shifts_json TEXT NOT NULL,
      pay_per_shift INTEGER NOT NULL DEFAULT 0,
      package_amount INTEGER NOT NULL DEFAULT 0,
      total_days INTEGER NOT NULL DEFAULT 1,
      daily_total INTEGER NOT NULL DEFAULT 0,
      grand_total INTEGER NOT NULL DEFAULT 0,
      is_package_salary INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'UNPAID',
      paid_at TEXT,
      note TEXT NOT NULL DEFAULT '',
      image_url TEXT,
      created_at TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      owner_uid TEXT NOT NULL DEFAULT 'LOCAL_GUEST',
      sync_status TEXT NOT NULL DEFAULT 'PENDING',
      is_deleted INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
    CREATE INDEX IF NOT EXISTS idx_jobs_start_date ON jobs(start_date);
    CREATE INDEX IF NOT EXISTS idx_jobs_owner_uid ON jobs(owner_uid);
    CREATE INDEX IF NOT EXISTS idx_jobs_owner_deleted_date ON jobs(owner_uid, is_deleted, start_date DESC, updated_at DESC);
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  // Safe migrations for existing databases
  try {
    await db.execAsync('ALTER TABLE jobs ADD COLUMN image_url TEXT;');
  } catch {
    // Column already exists
  }
  try {
    await db.execAsync(
      "ALTER TABLE jobs ADD COLUMN sync_status TEXT NOT NULL DEFAULT 'PENDING';"
    );
  } catch {
    // Column already exists
  }
  try {
    await db.execAsync(
      'ALTER TABLE jobs ADD COLUMN is_deleted INTEGER NOT NULL DEFAULT 0;'
    );
  } catch {
    // Column already exists
  }
  try {
    await db.execAsync(
      'ALTER TABLE jobs ADD COLUMN package_amount INTEGER NOT NULL DEFAULT 0;'
    );
  } catch {
    // Column already exists
  }
  try {
    await db.execAsync(
      'ALTER TABLE jobs ADD COLUMN version INTEGER NOT NULL DEFAULT 1;'
    );
  } catch {
    // Column already exists
  }
  try {
    await db.execAsync(
      "ALTER TABLE jobs ADD COLUMN owner_uid TEXT NOT NULL DEFAULT 'LOCAL_GUEST';"
    );
  } catch {
    // Column already exists
  }
  try {
    await db.execAsync('ALTER TABLE jobs ADD COLUMN paid_at TEXT;');
  } catch {
    // Column already exists
  }

  // Normalize any legacy NULL rows once so composite index `idx_jobs_owner_deleted_date` is always hit
  await db.execAsync(`
    UPDATE jobs SET owner_uid = 'LOCAL_GUEST' WHERE owner_uid IS NULL;
    UPDATE jobs SET is_deleted = 0 WHERE is_deleted IS NULL;
    PRAGMA user_version = ${DB_SCHEMA_VERSION};
  `);
}

export async function getSavedThemeId(): Promise<string | null> {
  if (Platform.OS === 'web') {
    if (typeof globalThis.localStorage === 'undefined') return null;
    try {
      return globalThis.localStorage.getItem(WEB_THEME_KEY);
    } catch {
      return null;
    }
  }
  try {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM app_settings WHERE key = 'theme_id'"
    );
    if (row?.value) return row.value;
  } catch {
    // Fall back to AsyncStorage backup below
  }
  try {
    return await AsyncStorage.getItem(WEB_THEME_KEY);
  } catch {
    return null;
  }
}

export async function saveThemeId(themeId: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof globalThis.localStorage === 'undefined') return;
    try {
      globalThis.localStorage.setItem(WEB_THEME_KEY, themeId);
    } catch {
      // Ignore storage quota errors
    }
    return;
  }
  try {
    await AsyncStorage.setItem(WEB_THEME_KEY, themeId);
  } catch {
    // Ignore storage errors
  }
  try {
    const db = await getDb();
    await db.runAsync(
      "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('theme_id', ?)",
      [themeId]
    );
  } catch {
    // AsyncStorage backup already persisted
  }
}

export async function getSavedSalaryMasked(): Promise<boolean> {
  try {
    const raw =
      Platform.OS === 'web'
        ? typeof globalThis.localStorage !== 'undefined'
          ? globalThis.localStorage.getItem(SALARY_MASKED_KEY)
          : null
        : await AsyncStorage.getItem(SALARY_MASKED_KEY);
    return raw === '1' || raw === 'true';
  } catch {
    return false;
  }
}

export async function saveSalaryMasked(masked: boolean): Promise<void> {
  const val = masked ? '1' : '0';
  try {
    if (Platform.OS === 'web') {
      if (typeof globalThis.localStorage === 'undefined') return;
      globalThis.localStorage.setItem(SALARY_MASKED_KEY, val);
      return;
    }
    await AsyncStorage.setItem(SALARY_MASKED_KEY, val);
  } catch {
    // Ignore storage errors
  }
}

export async function loadAmbientEffectsEnabled(): Promise<boolean> {
  try {
    if (Platform.OS === 'web') {
      if (typeof globalThis.localStorage === 'undefined') return true;
      const saved = globalThis.localStorage.getItem(AMBIENT_EFFECTS_KEY);
      return saved === null ? true : saved === '1';
    }
    const saved = await AsyncStorage.getItem(AMBIENT_EFFECTS_KEY);
    return saved === null ? true : saved === '1';
  } catch {
    return true;
  }
}

export async function saveAmbientEffectsEnabled(enabled: boolean): Promise<void> {
  const val = enabled ? '1' : '0';
  try {
    if (Platform.OS === 'web') {
      if (typeof globalThis.localStorage === 'undefined') return;
      globalThis.localStorage.setItem(AMBIENT_EFFECTS_KEY, val);
      return;
    }
    await AsyncStorage.setItem(AMBIENT_EFFECTS_KEY, val);
  } catch {
    // Ignore storage errors
  }
}

export async function getLastSyncedUid(): Promise<string | null> {
  if (Platform.OS === 'web') {
    if (typeof globalThis.localStorage === 'undefined') return null;
    try {
      return globalThis.localStorage.getItem(WEB_LAST_UID_KEY);
    } catch {
      return null;
    }
  }
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_settings WHERE key = 'last_synced_uid'"
  );
  return row?.value ?? null;
}

export async function setLastSyncedUid(uid: string | null): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof globalThis.localStorage === 'undefined') return;
    try {
      if (uid) {
        globalThis.localStorage.setItem(WEB_LAST_UID_KEY, uid);
      } else {
        globalThis.localStorage.removeItem(WEB_LAST_UID_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
    return;
  }
  const db = await getDb();
  if (uid) {
    await db.runAsync(
      "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('last_synced_uid', ?)",
      [uid]
    );
  } else {
    await db.runAsync("DELETE FROM app_settings WHERE key = 'last_synced_uid'");
  }
}

export async function getAuthMode(): Promise<StoredAuthMode> {
  try {
    const raw =
      Platform.OS === 'web'
        ? typeof globalThis.localStorage !== 'undefined'
          ? globalThis.localStorage.getItem(AUTH_MODE_KEY)
          : null
        : await AsyncStorage.getItem(AUTH_MODE_KEY);
    if (raw === 'LOCAL' || raw === 'CLOUD') return raw;
    return null;
  } catch {
    return null;
  }
}

export async function setAuthMode(mode: StoredAuthMode): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof globalThis.localStorage === 'undefined') return;
      if (mode) {
        globalThis.localStorage.setItem(AUTH_MODE_KEY, mode);
      } else {
        globalThis.localStorage.removeItem(AUTH_MODE_KEY);
      }
      return;
    }
    if (mode) {
      await AsyncStorage.setItem(AUTH_MODE_KEY, mode);
    } else {
      await AsyncStorage.removeItem(AUTH_MODE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function getCachedAuthUser(): Promise<StoredAuthUser | null> {
  try {
    const raw =
      Platform.OS === 'web'
        ? typeof globalThis.localStorage !== 'undefined'
          ? globalThis.localStorage.getItem(CACHED_AUTH_USER_KEY)
          : null
        : await AsyncStorage.getItem(CACHED_AUTH_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAuthUser> | null;
    if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid.trim()) {
      return null;
    }
    return {
      uid: parsed.uid.trim(),
      email: typeof parsed.email === 'string' ? parsed.email.trim() : '',
      displayName:
        typeof parsed.displayName === 'string' && parsed.displayName.trim()
          ? parsed.displayName.trim()
          : 'Người dùng Google',
      photoURL:
        typeof parsed.photoURL === 'string' && parsed.photoURL.trim()
          ? parsed.photoURL.trim()
          : undefined,
    };
  } catch {
    return null;
  }
}

export async function saveCachedAuthUser(
  user: StoredAuthUser | null
): Promise<void> {
  try {
    const serialized = user ? JSON.stringify(user) : null;
    if (Platform.OS === 'web') {
      if (typeof globalThis.localStorage === 'undefined') return;
      if (serialized) {
        globalThis.localStorage.setItem(CACHED_AUTH_USER_KEY, serialized);
      } else {
        globalThis.localStorage.removeItem(CACHED_AUTH_USER_KEY);
      }
      return;
    }
    if (serialized) {
      await AsyncStorage.setItem(CACHED_AUTH_USER_KEY, serialized);
    } else {
      await AsyncStorage.removeItem(CACHED_AUTH_USER_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function clearLocalJobs(): Promise<void> {
  if (Platform.OS === 'web') {
    writeWebJobs([]);
    return;
  }
  const db = await getDb();
  await db.runAsync('DELETE FROM jobs');
}

export async function getAllJobs(ownerUid?: string): Promise<Job[]> {
  if (Platform.OS === 'web') {
    const list = readWebJobs().filter(
      (j) =>
        !j.isDeleted &&
        (!ownerUid || (j.ownerUid || LOCAL_GUEST_UID) === ownerUid)
    );
    return sortJobsDesc(list);
  }

  const db = await getDb();
  if (ownerUid) {
    const rows = await db.getAllAsync<JobRow>(
      'SELECT * FROM jobs WHERE owner_uid = ? AND is_deleted = 0 ORDER BY start_date DESC, updated_at DESC',
      [ownerUid]
    );
    return rows.map(mapRowToJob);
  }
  const rows = await db.getAllAsync<JobRow>(
    'SELECT * FROM jobs WHERE is_deleted = 0 ORDER BY start_date DESC, updated_at DESC'
  );
  return rows.map(mapRowToJob);
}

export const getActiveJobs = getAllJobs;

export async function getAllJobsIncludingDeleted(
  ownerUid?: string
): Promise<Job[]> {
  if (Platform.OS === 'web') {
    const list = readWebJobs().filter(
      (j) => !ownerUid || (j.ownerUid || LOCAL_GUEST_UID) === ownerUid
    );
    return sortJobsDesc(list);
  }

  const db = await getDb();
  if (ownerUid) {
    const rows = await db.getAllAsync<JobRow>(
      'SELECT * FROM jobs WHERE owner_uid = ? ORDER BY start_date DESC, updated_at DESC',
      [ownerUid]
    );
    return rows.map(mapRowToJob);
  }
  const rows = await db.getAllAsync<JobRow>(
    'SELECT * FROM jobs ORDER BY start_date DESC, updated_at DESC'
  );
  return rows.map(mapRowToJob);
}

export async function getJobsByStatus(status: SalaryStatus): Promise<Job[]> {
  if (Platform.OS === 'web') {
    return readWebJobs()
      .filter((job) => !job.isDeleted && job.status === status)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
  }

  const db = await getDb();
  const rows = await db.getAllAsync<JobRow>(
    'SELECT * FROM jobs WHERE COALESCE(is_deleted, 0) = 0 AND status = ? ORDER BY start_date ASC',
    [status]
  );
  return rows.map(mapRowToJob);
}

export async function getJobById(id: string): Promise<Job | null> {
  if (Platform.OS === 'web') {
    return readWebJobs().find((job) => job.id === id) ?? null;
  }

  const db = await getDb();
  const row = await db.getFirstAsync<JobRow>(
    'SELECT * FROM jobs WHERE id = ?',
    [id]
  );
  return row ? mapRowToJob(row) : null;
}

export async function createJob(
  input: Omit<Job, 'id' | 'createdAt' | 'updatedAt' | 'syncStatus'> & {
    id?: string;
    syncStatus?: SyncStatus;
    updatedAt?: number;
    version?: number;
    ownerUid?: string;
  },
  ownerUidOverride?: string
): Promise<Job> {
  const nowIso = new Date().toISOString();
  const nowMs = input.updatedAt ?? Date.now();
  const id = input.id ?? generateId();
  const syncStatus: SyncStatus = input.syncStatus ?? 'PENDING';
  const version = Math.max(1, Math.round(input.version ?? 1));
  const ownerUid =
    ownerUidOverride?.trim() || input.ownerUid?.trim() || LOCAL_GUEST_UID;

  const todayIso = getTodayIso();
  const resolvedPaidAt =
    input.status === 'PAID'
      ? input.paidAt || (input.endDate < todayIso ? input.endDate : todayIso)
      : undefined;

  const newJob: Job = {
    ...input,
    id,
    paidAt: resolvedPaidAt,
    createdAt: nowIso,
    updatedAt: nowMs,
    version,
    ownerUid,
    syncStatus,
  };

  if (Platform.OS === 'web') {
    const jobs = readWebJobs();
    const index = jobs.findIndex((j) => j.id === id);
    if (index >= 0) {
      jobs[index] = newJob;
    } else {
      jobs.unshift(newJob);
    }
    writeWebJobs(jobs);
    return newJob;
  }

  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO jobs (
      id, job_name, start_date, end_date, shifts_json,
      pay_per_shift, package_amount, total_days, daily_total, grand_total,
      is_package_salary, status, paid_at, note, image_url, created_at, updated_at, version, owner_uid, sync_status, is_deleted
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.jobName,
      input.startDate,
      input.endDate,
      JSON.stringify(input.shifts),
      input.payPerShift,
      input.packageAmount ?? (input.isPackageSalary ? input.grandTotal : 0),
      input.totalDays,
      input.dailyTotal,
      input.grandTotal,
      input.isPackageSalary ? 1 : 0,
      input.status,
      resolvedPaidAt ?? null,
      input.note,
      input.imageUrl ?? null,
      nowIso,
      nowMs,
      version,
      ownerUid,
      syncStatus,
      0,
    ]
  );

  return newJob;
}

export async function saveJob(job: Job): Promise<Job> {
  const existing = await getJobById(job.id);
  if (existing) {
    const updated = await updateJob(job.id, job);
    return updated ?? job;
  }
  return createJob(job);
}

/**
 * Upserts a job pulled from Cloud Firestore preserving its remote `updatedAt`
 * and marking it as `SYNCED`.
 */
export async function upsertSyncedJob(
  job: Job,
  ownerUid?: string
): Promise<Job> {
  const resolvedOwner =
    ownerUid?.trim() || job.ownerUid?.trim() || LOCAL_GUEST_UID;
  const resolvedVersion = Math.max(1, Math.round(job.version ?? 1));
  const synced: Job = {
    ...job,
    updatedAt: parseUpdatedAt(job.updatedAt),
    version: resolvedVersion,
    ownerUid: resolvedOwner,
    syncStatus: 'SYNCED',
  };

  if (Platform.OS === 'web') {
    const jobs = readWebJobs();
    const index = jobs.findIndex((j) => j.id === synced.id);
    if (index >= 0) {
      jobs[index] = synced;
    } else {
      jobs.unshift(synced);
    }
    writeWebJobs(jobs);
    return synced;
  }

  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO jobs (
      id, job_name, start_date, end_date, shifts_json,
      pay_per_shift, package_amount, total_days, daily_total, grand_total,
      is_package_salary, status, paid_at, note, image_url, created_at, updated_at, version, owner_uid, sync_status, is_deleted
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      synced.id,
      synced.jobName,
      synced.startDate,
      synced.endDate,
      JSON.stringify(synced.shifts),
      synced.payPerShift,
      synced.packageAmount ?? (synced.isPackageSalary ? synced.grandTotal : 0),
      synced.totalDays,
      synced.dailyTotal,
      synced.grandTotal,
      synced.isPackageSalary ? 1 : 0,
      synced.status,
      synced.status === 'PAID' ? (synced.paidAt ?? null) : null,
      synced.note,
      synced.imageUrl ?? null,
      synced.createdAt ?? new Date().toISOString(),
      synced.updatedAt,
      resolvedVersion,
      resolvedOwner,
      'SYNCED',
      synced.isDeleted ? 1 : 0,
    ]
  );

  return synced;
}

export async function markJobSynced(id: string): Promise<void> {
  if (Platform.OS === 'web') {
    const jobs = readWebJobs();
    const idx = jobs.findIndex((j) => j.id === id);
    if (idx >= 0) {
      jobs[idx] = { ...jobs[idx], syncStatus: 'SYNCED' };
      writeWebJobs(jobs);
    }
    return;
  }

  const db = await getDb();
  await db.runAsync("UPDATE jobs SET sync_status = 'SYNCED' WHERE id = ?", [
    id,
  ]);
}

export async function updateJob(
  id: string,
  updates: Partial<Omit<Job, 'id' | 'createdAt'>>
): Promise<Job | null> {
  const existing = await getJobById(id);
  if (!existing) return null;

  const nextVersion =
    typeof updates.version === 'number' && updates.version > 0
      ? Math.round(updates.version)
      : (existing.version ?? 1) + 1;

  const nextStatus: SalaryStatus = updates.status ?? existing.status;
  const resolvedPaidAt =
    nextStatus === 'PAID'
      ? updates.paidAt ??
        (existing.status !== 'PAID' ? getTodayIso() : existing.paidAt)
      : undefined;

  const nextIsPackage =
    updates.isPackageSalary ?? existing.isPackageSalary;
  const nextGrandTotal = updates.grandTotal ?? existing.grandTotal;
  const resolvedPackageAmount = nextIsPackage
    ? updates.packageAmount ?? nextGrandTotal
    : 0;

  const merged: Job = {
    ...existing,
    ...updates,
    id: existing.id,
    isPackageSalary: nextIsPackage,
    grandTotal: nextGrandTotal,
    packageAmount: resolvedPackageAmount,
    status: nextStatus,
    paidAt: resolvedPaidAt,
    updatedAt: updates.updatedAt ?? Date.now(),
    version: nextVersion,
    ownerUid: updates.ownerUid ?? existing.ownerUid ?? LOCAL_GUEST_UID,
    syncStatus: updates.syncStatus ?? 'PENDING',
  };

  if (Platform.OS === 'web') {
    const jobs = readWebJobs();
    const index = jobs.findIndex((j) => j.id === id);
    if (index >= 0) {
      jobs[index] = merged;
      writeWebJobs(jobs);
    }
    return merged;
  }

  const db = await getDb();
  await db.runAsync(
    `UPDATE jobs SET
      job_name = ?, start_date = ?, end_date = ?, shifts_json = ?,
      pay_per_shift = ?, package_amount = ?, total_days = ?, daily_total = ?, grand_total = ?,
      is_package_salary = ?, status = ?, paid_at = ?, note = ?, image_url = ?, updated_at = ?, version = ?, owner_uid = ?, sync_status = ?
     WHERE id = ?`,
    [
      merged.jobName,
      merged.startDate,
      merged.endDate,
      JSON.stringify(merged.shifts),
      merged.payPerShift,
      merged.packageAmount ?? (merged.isPackageSalary ? merged.grandTotal : 0),
      merged.totalDays,
      merged.dailyTotal,
      merged.grandTotal,
      merged.isPackageSalary ? 1 : 0,
      merged.status,
      merged.paidAt ?? null,
      merged.note,
      merged.imageUrl ?? null,
      merged.updatedAt,
      merged.version ?? 1,
      merged.ownerUid ?? LOCAL_GUEST_UID,
      merged.syncStatus,
      id,
    ]
  );

  return merged;
}

export async function toggleJobStatus(id: string): Promise<Job | null> {
  const existing = await getJobById(id);
  if (!existing) return null;

  const nextStatus: SalaryStatus =
    existing.status === 'UNPAID' ? 'PAID' : 'UNPAID';
  return updateJob(id, { status: nextStatus, syncStatus: 'PENDING' });
}

export async function deleteJob(id: string): Promise<Job | null> {
  const existing = await getJobById(id);
  if (!existing) return null;

  const nowMs = Date.now();
  const nextVersion = (existing.version ?? 1) + 1;
  const tombstoned: Job = {
    ...existing,
    isDeleted: true,
    updatedAt: nowMs,
    version: nextVersion,
    syncStatus: 'PENDING',
  };

  if (Platform.OS === 'web') {
    const jobs = readWebJobs().map((j) => (j.id === id ? tombstoned : j));
    writeWebJobs(jobs);
    return tombstoned;
  }

  const db = await getDb();
  await db.runAsync(
    "UPDATE jobs SET is_deleted = 1, updated_at = ?, version = ?, sync_status = 'PENDING' WHERE id = ?",
    [nowMs, nextVersion, id]
  );
  return tombstoned;
}

/**
 * Permanently removes a job row from local SQLite/Web storage once its deletion
 * has been confirmed on Firestore (or when deleted remotely on another device).
 */
export async function hardDeleteJob(id: string): Promise<void> {
  if (Platform.OS === 'web') {
    const remaining = readWebJobs().filter((j) => j.id !== id);
    writeWebJobs(remaining);
    return;
  }

  const db = await getDb();
  await db.runAsync('DELETE FROM jobs WHERE id = ?', [id]);
}

export async function getUnpaidTotal(): Promise<number> {
  if (Platform.OS === 'web') {
    return readWebJobs()
      .filter((j) => !j.isDeleted && j.status === 'UNPAID')
      .reduce((sum, j) => sum + j.grandTotal, 0);
  }

  const db = await getDb();
  const row = await db.getFirstAsync<{ total: number | null }>(
    "SELECT SUM(grand_total) AS total FROM jobs WHERE COALESCE(is_deleted, 0) = 0 AND status = 'UNPAID'"
  );
  return row?.total ?? 0;
}

export async function getSavedMonthlyGoal(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(MONTHLY_GOAL_KEY);
    if (!raw) return DEFAULT_MONTHLY_GOAL;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0
      ? Math.round(parsed)
      : DEFAULT_MONTHLY_GOAL;
  } catch {
    return DEFAULT_MONTHLY_GOAL;
  }
}

export async function saveMonthlyGoal(goal: number): Promise<void> {
  const safe = Math.max(100_000, Math.round(goal));
  try {
    await AsyncStorage.setItem(MONTHLY_GOAL_KEY, String(safe));
  } catch {
    // ignore storage errors
  }
}

export async function getPrefsUpdatedAt(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_UPDATED_AT_KEY);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export async function setPrefsUpdatedAt(ts: number): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFS_UPDATED_AT_KEY, String(Math.round(ts)));
  } catch {
    // ignore storage errors
  }
}

export async function countPendingJobsForOwner(ownerUid: string): Promise<number> {
  const all = await getAllJobsIncludingDeleted(ownerUid);
  return all.filter((j) => j.syncStatus === 'PENDING').length;
}

export async function purgeJobsForOwner(ownerUid: string): Promise<void> {
  if (Platform.OS === 'web') {
    const remaining = readWebJobs().filter(
      (j) => (j.ownerUid || LOCAL_GUEST_UID) !== ownerUid
    );
    writeWebJobs(remaining);
    return;
  }
  const db = await getDb();
  await db.runAsync(
    "DELETE FROM jobs WHERE COALESCE(owner_uid, 'LOCAL_GUEST') = ?",
    [ownerUid]
  );
}

export async function countGuestJobs(): Promise<number> {
  const guestJobs = await getAllJobs(LOCAL_GUEST_UID);
  return guestJobs.length;
}

export async function adoptGuestJobsToOwner(targetUid: string): Promise<number> {
  const now = Date.now();
  if (Platform.OS === 'web') {
    let adopted = 0;
    const updated = readWebJobs().map((j) => {
      if ((j.ownerUid || LOCAL_GUEST_UID) === LOCAL_GUEST_UID && !j.isDeleted) {
        adopted += 1;
        return {
          ...j,
          ownerUid: targetUid,
          updatedAt: now,
          version: (j.version ?? 1) + 1,
          syncStatus: 'PENDING' as SyncStatus,
        };
      }
      return j;
    });
    writeWebJobs(updated);
    return adopted;
  }

  const db = await getDb();
  const res = await db.runAsync(
    "UPDATE jobs SET owner_uid = ?, updated_at = ?, version = COALESCE(version, 1) + 1, sync_status = 'PENDING' WHERE COALESCE(owner_uid, 'LOCAL_GUEST') = 'LOCAL_GUEST' AND COALESCE(is_deleted, 0) = 0",
    [targetUid, now]
  );
  return res.changes ?? 0;
}

export async function discardGuestJobs(): Promise<void> {
  await purgeJobsForOwner(LOCAL_GUEST_UID);
}

export async function clearCachedPreferences(): Promise<void> {
  await setLastSyncedUid(null);
  await saveCachedAuthUser(null);
  try {
    if (Platform.OS === 'web' && typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.removeItem(AMBIENT_EFFECTS_KEY);
    }
    await AsyncStorage.removeItem(PREFS_UPDATED_AT_KEY);
    await AsyncStorage.removeItem(MONTHLY_GOAL_KEY);
    await AsyncStorage.removeItem(AMBIENT_EFFECTS_KEY);
  } catch {
    // ignore storage errors
  }
}
