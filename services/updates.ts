import { Platform } from 'react-native';
import * as Updates from 'expo-updates';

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

let hasFetchedPendingUpdate = false;

/**
 * Checks EAS Update server in background without blocking UI or throwing offline errors.
 * Returns `true` only when a newer compatible JS bundle is available on the current channel.
 */
export async function checkForOtaUpdate(): Promise<boolean> {
  if (!isOtaUpdateSupported()) return false;
  if (hasFetchedPendingUpdate) return true;
  try {
    const result = await withTimeout(Updates.checkForUpdateAsync(), 10_000);
    return Boolean(result.isAvailable);
  } catch {
    // Offline or unreachable server — fail silently so offline UX is untouched
    return false;
  }
}

/**
 * Downloads the available OTA bundle and reloads the app immediately.
 */
export async function downloadAndApplyOtaUpdate(): Promise<
  'reloaded' | 'no-update' | 'failed'
> {
  if (!isOtaUpdateSupported()) return 'no-update';
  try {
    if (!hasFetchedPendingUpdate) {
      const fetched = await withTimeout(Updates.fetchUpdateAsync(), 35_000);
      if (!fetched.isNew) {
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
