import CryptoJS from 'crypto-js';
import * as ExpoCrypto from 'expo-crypto';
import { ThemeId } from '../constants/themes';
import { Job } from '../types/job';

const IV_HEX_RE = /^[0-9a-f]{32}$/i;

function generateRandomIvHex(): string {
  let bytes: Uint8Array;
  try {
    bytes = ExpoCrypto.getRandomBytes(16);
  } catch {
    const fallback = new Uint8Array(16);
    if (
      typeof globalThis.crypto !== 'undefined' &&
      typeof globalThis.crypto.getRandomValues === 'function'
    ) {
      globalThis.crypto.getRandomValues(fallback);
    } else {
      for (let i = 0; i < 16; i++) {
        fallback[i] = Math.floor(Math.random() * 256);
      }
    }
    bytes = fallback;
  }
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * React Native Hermes-safe AES-256-CBC encryption using `expo-crypto` native SecureRandom IV.
 * Avoids `CryptoJS.AES.encrypt(text, passphrase)` which crashes on Hermes because
 * `crypto-js` v4.2 calls Node/Web `crypto.getRandomValues` for OpenSSL salt generation.
 */
function encryptAes256(plaintext: string, hexKey: string): string {
  const ivHex = generateRandomIvHex();
  const keyWords = CryptoJS.enc.Hex.parse(hexKey);
  const ivWords = CryptoJS.enc.Hex.parse(ivHex);
  const encrypted = CryptoJS.AES.encrypt(plaintext, keyWords, {
    iv: ivWords,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  });
  return `v2:${ivHex}:${encrypted.ciphertext.toString(CryptoJS.enc.Base64)}`;
}

/**
 * Decrypts both `v2:<ivHex>:<base64Ciphertext>` (Hermes-safe) and legacy OpenSSL passphrase format.
 * Never throws on malformed UTF-8 / truncated IV / wrong key — returns `''` safely.
 */
function decryptAes256(payload: string, hexKey: string): string {
  try {
    if (payload.startsWith('v2:')) {
      const parts = payload.split(':');
      if (parts.length !== 3) return '';
      const [, ivHex, cipherB64] = parts;
      if (!IV_HEX_RE.test(ivHex) || !cipherB64) return '';
      const keyWords = CryptoJS.enc.Hex.parse(hexKey);
      const ivWords = CryptoJS.enc.Hex.parse(ivHex);
      const cipherParams = CryptoJS.lib.CipherParams.create({
        ciphertext: CryptoJS.enc.Base64.parse(cipherB64),
      });
      const decrypted = CryptoJS.AES.decrypt(cipherParams, keyWords, {
        iv: ivWords,
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7,
      });
      return decrypted.toString(CryptoJS.enc.Utf8);
    }

    // Legacy Web OpenSSL passphrase format fallback
    const bytes = CryptoJS.AES.decrypt(payload, hexKey);
    return bytes.toString(CryptoJS.enc.Utf8);
  } catch {
    return '';
  }
}

/**
 * Hardcoded application pepper combined with optional EXPO_PUBLIC_ENCRYPTION_PEPPER
 * so only the exact matching Gmail address can derive the 256-bit AES key.
 */
const HARDCODED_APP_PEPPER =
  'WST_E2EE_V1::9f4c2b7e1a8d5036::Aluong_WorkSalaryTracker_GmailBound_2026!@#';

const PBKDF2_ITERATIONS = 10_000;
const KEY_SIZE_WORDS = 256 / 32;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const derivedKeyCache = new Map<string, string>();

export interface EncryptedCloudJobDoc {
  id: string;
  encryptedPayload: string;
  mac?: string;
  encryptionVersion: 1;
  version?: number;
  updatedAt: number;
  isDeleted: boolean;
}

export interface DecryptedPreferencesPayload {
  themeId: ThemeId;
  reminderEnabled: boolean;
  ambientEffectsEnabled?: boolean;
  monthlyGoal?: number;
  defaultShifts: { shiftName: string; timeRange: string }[];
}

export interface EncryptedCloudPrefsDoc {
  encryptedPrefs: string;
  mac?: string;
  encryptionVersion: 1;
  updatedAt: number;
}

interface SensitiveJobPayload {
  jobName: string;
  startDate: string;
  endDate: string;
  shifts: Job['shifts'];
  payPerShift: number;
  packageAmount: number;
  totalDays: number;
  dailyTotal: number;
  grandTotal: number;
  isPackageSalary: boolean;
  status: Job['status'];
  paidAt?: string | null;
  note: string;
  imageUrl: string | null;
  createdAt: string;
}

function getEffectivePepper(): string {
  const envPepper = process.env.EXPO_PUBLIC_ENCRYPTION_PEPPER?.trim();
  return envPepper ? `${HARDCODED_APP_PEPPER}::${envPepper}` : HARDCODED_APP_PEPPER;
}

/**
 * Deterministically derives a 256-bit AES encryption key strictly bound to
 * the normalized Gmail identity using PBKDF2-SHA256 (10,000 iterations).
 */
export function deriveGmailEncryptionKey(gmailEmail: string): string {
  const normalized = gmailEmail.trim().toLowerCase();
  if (!normalized || !EMAIL_RE.test(normalized)) {
    throw new Error(
      'Địa chỉ Gmail không hợp lệ — không thể tạo khóa mã hóa E2EE.'
    );
  }

  const cached = derivedKeyCache.get(normalized);
  if (cached) return cached;

  const key = CryptoJS.PBKDF2(normalized, getEffectivePepper(), {
    keySize: KEY_SIZE_WORDS,
    iterations: PBKDF2_ITERATIONS,
    hasher: CryptoJS.algo.SHA256,
  }).toString(CryptoJS.enc.Hex);

  derivedKeyCache.set(normalized, key);
  return key;
}

/**
 * Clears all cached derived encryption keys from memory (called on sign-out).
 */
export function clearDerivedKeyCache(): void {
  derivedKeyCache.clear();
}

function computeEnvelopeMac(derivedKey: string, canonicalData: string): string {
  const macSubkey = CryptoJS.HmacSHA256('WST_MAC_SUBKEY_V1', derivedKey).toString(
    CryptoJS.enc.Hex
  );
  return CryptoJS.HmacSHA256(canonicalData, macSubkey).toString(CryptoJS.enc.Hex);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Encrypts all 7 sensitive domain fields of a Job into AES-256 ciphertext.
 * Zero plaintext fields (jobName, salary, note, imageUrl, shifts) are stored in Firestore.
 */
export function encryptJobForCloud(
  job: Job,
  gmailEmail: string
): EncryptedCloudJobDoc {
  const key = deriveGmailEncryptionKey(gmailEmail);

  const sensitive: SensitiveJobPayload = {
    jobName: job.jobName ?? '',
    startDate: job.startDate ?? '',
    endDate: job.endDate ?? '',
    shifts: Array.isArray(job.shifts) ? job.shifts : [],
    payPerShift: job.payPerShift ?? 0,
    packageAmount:
      job.packageAmount ?? (job.isPackageSalary ? job.grandTotal ?? 0 : 0),
    totalDays: job.totalDays ?? 1,
    dailyTotal: job.dailyTotal ?? 0,
    grandTotal: job.grandTotal ?? 0,
    isPackageSalary: Boolean(job.isPackageSalary),
    status: job.status === 'PAID' ? 'PAID' : 'UNPAID',
    paidAt: job.status === 'PAID' ? (job.paidAt ?? null) : null,
    note: job.note ?? '',
    imageUrl: job.imageUrl ?? null,
    createdAt: job.createdAt ?? new Date().toISOString(),
  };

  const encryptedPayload = encryptAes256(JSON.stringify(sensitive), key);
  const updatedAt = job.updatedAt || Date.now();
  const version = Math.max(1, Math.round(job.version ?? 1));
  const isDeleted = Boolean(job.isDeleted);
  const mac = computeEnvelopeMac(
    key,
    `1:${job.id}:${updatedAt}:${isDeleted ? '1' : '0'}:${encryptedPayload}`
  );

  return {
    id: job.id,
    encryptedPayload,
    mac,
    encryptionVersion: 1,
    version,
    updatedAt,
    isDeleted,
  };
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function safeNonNegNumber(val: unknown, fallback = 0): number {
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
}

function safeIsoDate(val: unknown, fallback: string): string {
  return typeof val === 'string' && ISO_DATE_RE.test(val.trim())
    ? val.trim()
    : fallback;
}

function safeShifts(raw: unknown): Job['shifts'] {
  if (!Array.isArray(raw)) {
    return [{ shiftName: 'Ca Sáng', timeRange: '07:00 - 11:00' }];
  }
  const cleaned: Job['shifts'] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const s = item as { shiftName?: unknown; timeRange?: unknown };
    const name =
      s.shiftName === 'Ca Sáng' ||
      s.shiftName === 'Ca Chiều' ||
      s.shiftName === 'Ca Tối'
        ? s.shiftName
        : 'Ca Sáng';
    const range =
      typeof s.timeRange === 'string' && s.timeRange.trim().length > 0
        ? s.timeRange.trim()
        : '07:00 - 11:00';
    cleaned.push({ shiftName: name, timeRange: range });
  }
  return cleaned.length > 0
    ? cleaned
    : [{ shiftName: 'Ca Sáng', timeRange: '07:00 - 11:00' }];
}

/**
 * Decrypts a Firestore `EncryptedCloudJobDoc` back into a sanitized local `Job`.
 * Verifies Encrypt-then-MAC integrity tag when present and returns `null` safely
 * if the Gmail key does not match, ciphertext was tampered with, or JSON is corrupted.
 */
export function decryptJobFromCloud(
  cloudDoc: Partial<EncryptedCloudJobDoc> & { id: string },
  gmailEmail: string
): Job | null {
  if (!cloudDoc.encryptedPayload || typeof cloudDoc.encryptedPayload !== 'string') {
    return null;
  }

  try {
    const key = deriveGmailEncryptionKey(gmailEmail);
    if (typeof cloudDoc.mac === 'string' && cloudDoc.mac.length > 0) {
      const updatedAt =
        typeof cloudDoc.updatedAt === 'number' ? cloudDoc.updatedAt : 0;
      const isDeleted = Boolean(cloudDoc.isDeleted);
      const expectedMac = computeEnvelopeMac(
        key,
        `1:${cloudDoc.id}:${updatedAt}:${isDeleted ? '1' : '0'}:${cloudDoc.encryptedPayload}`
      );
      if (!constantTimeEqual(cloudDoc.mac, expectedMac)) {
        return null;
      }
    }

    const plaintext = decryptAes256(cloudDoc.encryptedPayload, key);
    if (!plaintext) return null;

    const parsed = JSON.parse(plaintext) as Partial<SensitiveJobPayload> | null;
    if (!parsed || typeof parsed !== 'object') return null;

    const fallbackDate = new Date().toISOString().slice(0, 10);
    const startDate = safeIsoDate(parsed.startDate, fallbackDate);
    const endCandidate = safeIsoDate(parsed.endDate, startDate);
    const endDate = endCandidate < startDate ? startDate : endCandidate;
    const isPackageSalary = Boolean(parsed.isPackageSalary);
    const grandTotal = safeNonNegNumber(parsed.grandTotal, 0);
    const status = parsed.status === 'PAID' ? 'PAID' : 'UNPAID';
    const paidAt =
      status === 'PAID' &&
      typeof parsed.paidAt === 'string' &&
      ISO_DATE_RE.test(parsed.paidAt.trim())
        ? parsed.paidAt.trim()
        : undefined;

    return {
      id: cloudDoc.id,
      jobName: typeof parsed.jobName === 'string' ? parsed.jobName : '',
      startDate,
      endDate,
      shifts: safeShifts(parsed.shifts),
      payPerShift: safeNonNegNumber(parsed.payPerShift, 0),
      packageAmount: isPackageSalary
        ? safeNonNegNumber(parsed.packageAmount, grandTotal)
        : 0,
      totalDays: Math.max(1, safeNonNegNumber(parsed.totalDays, 1)),
      dailyTotal: safeNonNegNumber(parsed.dailyTotal, grandTotal),
      grandTotal,
      isPackageSalary,
      status,
      paidAt,
      note: typeof parsed.note === 'string' ? parsed.note : '',
      imageUrl:
        typeof parsed.imageUrl === 'string' && parsed.imageUrl.trim().length > 0
          ? parsed.imageUrl.trim()
          : undefined,
      createdAt:
        typeof parsed.createdAt === 'string' && parsed.createdAt.length > 0
          ? parsed.createdAt
          : new Date().toISOString(),
      updatedAt:
        typeof cloudDoc.updatedAt === 'number' &&
        Number.isFinite(cloudDoc.updatedAt)
          ? cloudDoc.updatedAt
          : Date.now(),
      version:
        typeof cloudDoc.version === 'number' &&
        Number.isFinite(cloudDoc.version) &&
        cloudDoc.version > 0
          ? Math.round(cloudDoc.version)
          : 1,
      syncStatus: 'SYNCED',
      isDeleted: Boolean(cloudDoc.isDeleted),
    };
  } catch {
    return null;
  }
}

/**
 * Encrypts user theme & shift preset preferences for `users/{uid}/settings/preferences`.
 */
export function encryptPreferencesForCloud(
  prefs: DecryptedPreferencesPayload,
  gmailEmail: string,
  customUpdatedAt?: number
): EncryptedCloudPrefsDoc {
  const key = deriveGmailEncryptionKey(gmailEmail);
  const encryptedPrefs = encryptAes256(JSON.stringify(prefs), key);
  const updatedAt =
    typeof customUpdatedAt === 'number' && customUpdatedAt > 0
      ? customUpdatedAt
      : Date.now();
  const mac = computeEnvelopeMac(key, `1:prefs:${updatedAt}:${encryptedPrefs}`);

  return {
    encryptedPrefs,
    mac,
    encryptionVersion: 1,
    updatedAt,
  };
}

/**
 * Decrypts `users/{uid}/settings/preferences` back into `DecryptedPreferencesPayload`.
 */
export function decryptPreferencesFromCloud(
  cloudDoc: Partial<EncryptedCloudPrefsDoc>,
  gmailEmail: string
): DecryptedPreferencesPayload | null {
  if (!cloudDoc.encryptedPrefs || typeof cloudDoc.encryptedPrefs !== 'string') {
    return null;
  }

  try {
    const key = deriveGmailEncryptionKey(gmailEmail);
    if (typeof cloudDoc.mac === 'string' && cloudDoc.mac.length > 0) {
      const updatedAt =
        typeof cloudDoc.updatedAt === 'number' ? cloudDoc.updatedAt : 0;
      const expectedMac = computeEnvelopeMac(
        key,
        `1:prefs:${updatedAt}:${cloudDoc.encryptedPrefs}`
      );
      if (!constantTimeEqual(cloudDoc.mac, expectedMac)) {
        return null;
      }
    }

    const plaintext = decryptAes256(cloudDoc.encryptedPrefs, key);
    if (!plaintext) return null;
    const parsed = JSON.parse(plaintext) as DecryptedPreferencesPayload | null;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}
