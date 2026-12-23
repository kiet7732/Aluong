import { Platform } from 'react-native';
import * as Updates from 'expo-updates';

export interface OtaUpdateInfo {
  version?: string;
  createdAt?: string;
  notes: string;
}

const DEFAULT_UPDATE_NOTES =
  'Cải thiện hiệu năng, tối ưu giao diện và sửa các lỗi nhỏ để ứng dụng hoạt động mượt mà, ổn định hơn.';

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timerId: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timerId = setTimeout(() => reject(new Error('UPDATE_TIMEOUT')), ms);
    }),
  ]).finally(() => {
    if (timerId !== undefined) clearTimeout(timerId);
  });
}

export function isOtaUpdateSupported(): boolean {
  if (Platform.OS === 'web' || __DEV__) return false;
  try {
    return Boolean(Updates.isEnabled);
  } catch {
    return false;
  }
}

function formatManifestDate(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return undefined;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} • ${hh}:${min}`;
}

function extractUpdateInfo(manifest: unknown): OtaUpdateInfo {
  const m =
    manifest && typeof manifest === 'object'
      ? (manifest as Record<string, unknown>)
      : {};
  const extra =
    m.extra && typeof m.extra === 'object'
      ? (m.extra as Record<string, unknown>)
      : {};
  const expoClient =
    extra.expoClient && typeof extra.expoClient === 'object'
      ? (extra.expoClient as Record<string, unknown>)
      : {};
  const clientExtra =
    expoClient.extra && typeof expoClient.extra === 'object'
      ? (expoClient.extra as Record<string, unknown>)
      : {};
  const metadata =
    m.metadata && typeof m.metadata === 'object'
      ? (m.metadata as Record<string, unknown>)
      : {};

  const candidates = [
    clientExtra.releaseNotes,
    metadata.message,
    extra.message,
    m.message,
  ];
  let notes = DEFAULT_UPDATE_NOTES;
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length > 0) {
      notes = c.trim();
      break;
    }
    if (Array.isArray(c)) {
      const joined = c
        .filter((line): line is string => typeof line === 'string' && line.trim().length > 0)
        .map((line) => line.trim())
        .join('\n');
      if (joined.length > 0) {
        notes = joined;
        break;
      }
    }
  }

  const version =
    typeof expoClient.version === 'string' && expoClient.version.trim()
      ? expoClient.version.trim()
      : undefined;

  return {
    version,
    createdAt: formatManifestDate(m.createdAt),
    notes,
  };
}

let hasFetchedPendingUpdate = false;
let cachedAvailableUpdate: OtaUpdateInfo | null = null;
let inFlightFetchPromise: Promise<Updates.UpdateFetchResult> | null = null;

/**
 * Checks EAS Update server in background without blocking UI or throwing offline errors.
 * Returns `OtaUpdateInfo` when a newer compatible JS bundle is available on the current channel.
 */
export async function checkForOtaUpdate(): Promise<OtaUpdateInfo | null> {
  if (!isOtaUpdateSupported()) return null;
  if (hasFetchedPendingUpdate && cachedAvailableUpdate) {
    return cachedAvailableUpdate;
  }
  try {
    const result = await withTimeout(Updates.checkForUpdateAsync(), 10_000);
    if (!result.isAvailable) return null;
    cachedAvailableUpdate = extractUpdateInfo(result.manifest);
    return cachedAvailableUpdate;
  } catch {
    // Offline or unreachable server — fail silently so offline UX is untouched
    return null;
  }
}

/**
 * Downloads the available OTA bundle and reloads the app immediately.
 * Deduplicates in-flight downloads and tracks late completions after timeout so slow networks never false-report `no-update`.
 */
export async function downloadAndApplyOtaUpdate(): Promise<
  'reloaded' | 'no-update' | 'failed'
> {
  if (!isOtaUpdateSupported()) return 'no-update';
  try {
    if (!hasFetchedPendingUpdate) {
      if (!inFlightFetchPromise) {
        const rawFetch = Updates.fetchUpdateAsync();
        inFlightFetchPromise = rawFetch;
        void rawFetch
          .then((res) => {
            if (res.isNew) {
              hasFetchedPendingUpdate = true;
            }
          })
          .catch(() => {})
          .finally(() => {
            if (inFlightFetchPromise === rawFetch) {
              inFlightFetchPromise = null;
            }
          });
      }
      const fetched = await withTimeout(inFlightFetchPromise, 35_000);
      if (!fetched.isNew && !hasFetchedPendingUpdate) {
        cachedAvailableUpdate = null;
        return 'no-update';
      }
      hasFetchedPendingUpdate = true;
    }
    await Updates.reloadAsync();
    return 'reloaded';
  } catch {
    return 'failed';
  }
}
