import { Platform } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { Directory, File as ExpoFile, Paths } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import { getAuthenticatedCloudSession } from './firebase';

const prefetchedUrls = new Set<string>();

interface CloudinaryUploadResponse {
  secure_url?: string;
  error?: {
    message?: string;
  };
}

export interface UploadImageResult {
  url: string;
  uploadedToCloud: boolean;
  reason?: 'unauthenticated' | 'unconfigured' | 'offline';
}

export function isCloudinaryConfigured(): boolean {
  const cloudName = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim() || '';
  const uploadPreset =
    process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET?.trim() || '';
  return Boolean(
    cloudName &&
      uploadPreset &&
      !cloudName.startsWith('your_') &&
      !uploadPreset.startsWith('your_')
  );
}

export const hasCloudinaryConfig = isCloudinaryConfigured;

export function isLocalImageUri(uri?: string): boolean {
  const lower = (uri ?? '').trim().toLowerCase();
  return (
    lower.startsWith('file://') ||
    lower.startsWith('content://') ||
    lower.startsWith('blob:') ||
    lower.startsWith('data:image/')
  );
}

/**
 * Injects Cloudinary automatic delivery transformations
 * (`f_auto,q_auto,w_${width},c_limit`) right after `/upload/` and forces `https://`.
 * Preserves local URIs (`file://`, `content://`, `blob:`, `data:image/`) untouched.
 */
export function getOptimizedCloudinaryUrl(
  url?: string,
  width: number = 800
): string | undefined {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return undefined;

  if (isLocalImageUri(trimmed)) return trimmed;

  const lower = trimmed.toLowerCase();
  if (!lower.startsWith('https://') && !lower.startsWith('http://')) {
    return undefined;
  }

  const normalizedUrl = lower.startsWith('http://res.cloudinary.com/')
    ? `https://${trimmed.slice('http://'.length)}`
    : trimmed;

  if (!normalizedUrl.toLowerCase().startsWith('https://')) {
    return undefined;
  }

  if (!normalizedUrl.toLowerCase().includes('res.cloudinary.com')) {
    return normalizedUrl;
  }

  const marker = '/upload/';
  const idx = normalizedUrl.indexOf(marker);
  if (idx === -1) return normalizedUrl;

  const afterMarker = normalizedUrl.slice(idx + marker.length);
  if (afterMarker.startsWith('f_auto,')) return normalizedUrl;

  return `${normalizedUrl.slice(0, idx + marker.length)}f_auto,q_auto:good,w_${width},c_limit/${afterMarker}`;
}

/**
 * Warms `expo-image` memory+disk cache in the background for remote job images
 * so opening JobDetailSheet renders recruitment posters in 0ms.
 */
export function prefetchJobImages(
  rawUrls: (string | undefined)[],
  width: number = 800
): void {
  const toPrefetch: string[] = [];
  for (const raw of rawUrls) {
    if (!raw || isLocalImageUri(raw)) continue;
    const optimized = getOptimizedCloudinaryUrl(raw, width);
    if (!optimized || prefetchedUrls.has(optimized)) continue;
    prefetchedUrls.add(optimized);
    toPrefetch.push(optimized);
    if (toPrefetch.length >= 12) break;
  }
  if (toPrefetch.length === 0) return;
  void ExpoImage.prefetch(toPrefetch, 'memory-disk').catch(() => {
    toPrefetch.forEach((u) => prefetchedUrls.delete(u));
  });
}

/**
 * Clears in-memory prefetched image tracking and `expo-image` RAM cache on sign-out
 * so images from a previous account never linger in memory.
 */
export function clearImageCache(): void {
  prefetchedUrls.clear();
  void ExpoImage.clearMemoryCache().catch(() => {});
}

interface CompressedImageResult {
  uri: string;
  base64?: string;
}

/**
 * Resizes and compresses a recruitment poster on-device (max width 1080px, JPEG 0.72)
 * before local save or cloud upload, shrinking ~5MB screenshots to ~120-180KB for fast 4G uploads.
 * Requests `base64: true` so Android uploads use reliable JSON HTTPS POST instead of
 * flaky OkHttp `FormData` multipart file reads.
 */
async function compressImageOnDevice(
  localUri: string
): Promise<CompressedImageResult> {
  if (localUri.trim().toLowerCase().startsWith('data:image/')) {
    return { uri: localUri };
  }
  try {
    const manipulated = await ImageManipulator.manipulateAsync(
      localUri,
      [{ resize: { width: 1080 } }],
      {
        compress: 0.72,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      }
    );
    return {
      uri: manipulated.uri || localUri,
      base64: manipulated.base64 || undefined,
    };
  } catch {
    return { uri: localUri };
  }
}

/**
 * Reads a native local file/content URI as a base64 data URI when `ImageManipulator`
 * did not return inline base64.
 */
async function readNativeBase64DataUri(uri: string): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  if (uri.trim().toLowerCase().startsWith('data:image/')) {
    return uri.trim();
  }
  try {
    const file = new ExpoFile(uri);
    const b64 = await file.base64();
    if (b64 && b64.length > 0) {
      return `data:image/jpeg;base64,${b64}`;
    }
  } catch {
    // Fall back to FormData below
  }
  return null;
}

/**
 * Converts a temporary web blob URI into a persistent base64 data URI
 * so locally saved images survive browser page reloads in Local Mode.
 */
async function persistLocalWebUri(uri: string): Promise<string> {
  if (Platform.OS !== 'web' || uri.startsWith('data:image/')) {
    return uri;
  }
  try {
    const res = await fetch(uri);
    const blob = await res.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : uri);
      reader.onerror = () => resolve(uri);
      reader.readAsDataURL(blob);
    });
  } catch {
    return uri;
  }
}

/**
 * Copies a volatile cache/picker image URI into `Paths.document/job_images/` on Native
 * (or converts `blob:` to `data:image/` on Web) so offline/local job images survive
 * Android OS cache cleanup and app restarts.
 */
export async function persistLocalImageForOffline(uri: string): Promise<string> {
  const trimmed = (uri ?? '').trim();
  if (!trimmed) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;

  if (Platform.OS === 'web') {
    return persistLocalWebUri(trimmed);
  }

  if (trimmed.toLowerCase().startsWith('data:image/')) {
    return trimmed;
  }

  // Already persisted inside our permanent app documents folder
  if (trimmed.includes('/job_images/')) {
    return trimmed;
  }

  try {
    const dir = new Directory(Paths.document, 'job_images');
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
    const fileName = `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
    const dest = new ExpoFile(dir, fileName);
    const src = new ExpoFile(trimmed);
    src.copy(dest);
    return dest.uri;
  } catch {
    return trimmed;
  }
}

const MAX_CLOUDINARY_BASE64_CHARS = 9_000_000; // ~6.7MB binary, safely under 10MB Cloudinary free limit

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

async function postToCloudinaryOnce(
  endpoint: string,
  uploadPreset: string,
  base64DataUri: string | null,
  compressedUri: string
): Promise<{ ok: boolean; status: number; data: CloudinaryUploadResponse }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30_000);
  let response: Response;
  try {
    if (base64DataUri) {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          file: base64DataUri,
          upload_preset: uploadPreset,
          folder: 'job_recruitments',
        }),
        signal: controller.signal,
      });
    } else {
      const formData = new FormData();
      if (Platform.OS === 'web') {
        const res = await fetch(compressedUri);
        const blob = await res.blob();
        formData.append('file', blob, 'job_recruitment.jpg');
      } else {
        formData.append('file', {
          uri: compressedUri,
          type: 'image/jpeg',
          name: 'job_recruitment.jpg',
        } as unknown as Blob);
      }
      formData.append('upload_preset', uploadPreset);
      formData.append('folder', 'job_recruitments');

      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
        },
        body: formData,
        signal: controller.signal,
      });
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Quá thời gian tải ảnh (30s), vui lòng kiểm tra mạng.');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }

  let data: CloudinaryUploadResponse = {};
  try {
    data = (await response.json()) as CloudinaryUploadResponse;
  } catch {
    // Handle non-JSON HTML responses from Cloudinary 502/503/504 gateway errors cleanly
  }

  return { ok: response.ok, status: response.status, data };
}

/**
 * Strict Auth-Gated Cloudinary Upload:
 * 1. Validates non-empty URI & checks local file existence on Native.
 * 2. Compresses on-device first (`1280px`, JPEG `0.75`, inline base64).
 * 3. If user is NOT signed in (`getAuthenticatedCloudSession() === null`),
 *    NEVER makes any Cloudinary network call — persists compressed image in `Paths.document/job_images/`.
 * 4. If user IS signed in, uploads via HTTPS JSON POST (with 1 automatic retry on transient failure)
 *    and returns the HTTPS `secure_url`.
 */
export async function uploadJobImageWithStatus(
  localUri: string
): Promise<UploadImageResult> {
  const trimmedUri = (localUri ?? '').trim();
  if (!trimmedUri) {
    throw new Error('Đường dẫn ảnh không hợp lệ (empty file).');
  }

  // Already an HTTPS remote image (e.g. already on Cloudinary) -> skip redundant re-upload
  if (/^https?:\/\//i.test(trimmedUri)) {
    const httpsUrl = trimmedUri.replace(/^http:\/\//i, 'https://');
    return { url: httpsUrl, uploadedToCloud: true };
  }

  // Fast-fail if a local file:// image was already deleted from disk
  if (Platform.OS !== 'web' && trimmedUri.toLowerCase().startsWith('file://')) {
    try {
      const existingFile = new ExpoFile(trimmedUri);
      if (!existingFile.exists) {
        throw new Error('File ảnh trên máy không còn tồn tại (ENOENT).');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('ENOENT')) {
        throw err;
      }
    }
  }

  const compressed = await compressImageOnDevice(trimmedUri);
  const compressedUri = compressed.uri;

  // Strict Auth Gate: zero Cloudinary network requests in Local Mode
  const session = getAuthenticatedCloudSession();
  if (!session) {
    const localSafeUri = await persistLocalImageForOffline(compressedUri);
    return {
      url: localSafeUri,
      uploadedToCloud: false,
      reason: 'unauthenticated',
    };
  }

  if (!isCloudinaryConfigured()) {
    const localSafeUri = await persistLocalImageForOffline(compressedUri);
    return {
      url: localSafeUri,
      uploadedToCloud: false,
      reason: 'unconfigured',
    };
  }

  const cloudName = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME!.trim();
  const uploadPreset =
    process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET!.trim();

  const endpoint = `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`;

  // Prefer JSON base64 data URI upload on Android/iOS (avoids React Native FormData/OkHttp file-URI failures)
  let base64DataUri: string | null = null;
  if (compressedUri.trim().toLowerCase().startsWith('data:image/')) {
    base64DataUri = compressedUri.trim();
  } else if (compressed.base64) {
    base64DataUri = `data:image/jpeg;base64,${compressed.base64}`;
  } else if (Platform.OS !== 'web') {
    base64DataUri = await readNativeBase64DataUri(compressedUri);
  }

  // Guard against Cloudinary 10MB free-tier upload limit on very large raw images
  if (base64DataUri && base64DataUri.length > MAX_CLOUDINARY_BASE64_CHARS) {
    try {
      const smaller = await ImageManipulator.manipulateAsync(
        compressedUri,
        [{ resize: { width: 960 } }],
        {
          compress: 0.55,
          format: ImageManipulator.SaveFormat.JPEG,
          base64: true,
        }
      );
      if (smaller.base64) {
        base64DataUri = `data:image/jpeg;base64,${smaller.base64}`;
      }
    } catch {
      // Keep original base64DataUri
    }
  }

  let lastResult: {
    ok: boolean;
    status: number;
    data: CloudinaryUploadResponse;
  } | null = null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      lastResult = await postToCloudinaryOnce(
        endpoint,
        uploadPreset,
        base64DataUri,
        compressedUri
      );
      if (lastResult.ok && lastResult.data.secure_url) {
        break;
      }
      if (!isRetryableStatus(lastResult.status) || attempt === 1) {
        break;
      }
    } catch (err) {
      lastError = err;
      if (attempt === 1) {
        throw err;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  if (!lastResult) {
    throw lastError instanceof Error
      ? lastError
      : new Error('Không thể kết nối tới Cloudinary.');
  }

  if (!lastResult.ok || !lastResult.data.secure_url) {
    throw new Error(
      lastResult.data.error?.message ||
        `Tải ảnh lên Cloudinary thất bại (HTTP ${lastResult.status}).`
    );
  }

  const secureUrl = lastResult.data.secure_url.startsWith('http://')
    ? `https://${lastResult.data.secure_url.slice('http://'.length)}`
    : lastResult.data.secure_url;

  return {
    url: secureUrl,
    uploadedToCloud: true,
  };
}

export async function uploadJobImage(localUri: string): Promise<string> {
  const result = await uploadJobImageWithStatus(localUri);
  return result.url;
}
