import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  setDoc,
} from 'firebase/firestore';
import { ThemeId } from '../constants/themes';
import { Job } from '../types/job';
import {
  isCloudinaryConfigured,
  isLocalImageUri,
  uploadJobImageWithStatus,
} from './cloudinary';
import {
  decryptJobFromCloud,
  decryptPreferencesFromCloud,
  EncryptedCloudJobDoc,
  EncryptedCloudPrefsDoc,
  encryptJobForCloud,
  encryptPreferencesForCloud,
} from './cryptoService';
import {
  getAllJobsIncludingDeleted,
  getPrefsUpdatedAt,
  hardDeleteJob,
  markJobSynced,
  saveAmbientEffectsEnabled,
  saveMonthlyGoal,
  saveThemeId,
  setPrefsUpdatedAt,
  updateJob,
  upsertSyncedJob,
} from './database';
import {
  getAuthenticatedCloudSession,
  getFirebaseFirestore,
} from './firebase';
import { saveReminderPreference } from './notifications';

export interface SyncedPreferencesResult {
  themeId?: ThemeId;
  reminderEnabled?: boolean;
  ambientEffectsEnabled?: boolean;
  monthlyGoal?: number;
}

export interface SyncResult {
  pulledCount: number;
  pushedCount: number;
  deferredImagesUploaded: number;
  decryptionFailedCount: number;
  failedItemCount: number;
  syncedThemeId?: ThemeId;
  syncedPrefs?: SyncedPreferencesResult;
  syncedAt: number;
}

const DEFAULT_SHIFT_PRESETS = [
  { shiftName: 'Ca Sáng', timeRange: '07:00 - 11:00' },
  { shiftName: 'Ca Chiều', timeRange: '15:00 - 21:00' },
  { shiftName: 'Ca Tối', timeRange: '18:00 - 22:00' },
];

/**
 * Wraps any Firestore promise with a clean, leak-free timeout (always clears its timer).
 */
async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  let timerId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timerId = setTimeout(() => reject(new Error(label)), timeoutMs);
      }),
    ]);
  } finally {
    if (timerId !== undefined) clearTimeout(timerId);
  }
}

/**
 * Deferred Media Upload: if a local job still references a local image URI
 * (`file://`, `content://`, `blob:`, `data:image/`), upload it to Cloudinary
 * now that the user is signed in, persist the HTTPS `secure_url` locally,
 * and return the updated job ready for E2EE Firestore upload.
 */
function isMissingLocalFileError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('enoent') ||
    msg.includes('no such file') ||
    msg.includes('not found') ||
    msg.includes('does not exist') ||
    msg.includes('failed to read') ||
    msg.includes('cannot open') ||
    msg.includes('invalid image') ||
    msg.includes('unsupported') ||
    msg.includes('empty file')
  );
}

/**
 * Clock-skew-resistant version comparison:
 * Compares monotonic integer `version` first; falls back to `updatedAt` tie-breaker.
 */
function isCloudNewerThanLocal(cloudJob: Job, localJob: Job): boolean {
  const cloudVer = cloudJob.version ?? 1;
  const localVer = localJob.version ?? 1;
  if (cloudVer !== localVer) {
    return cloudVer > localVer;
  }
  return cloudJob.updatedAt > localJob.updatedAt;
}

function isLocalNewerThanCloud(localJob: Job, cloudJob: Job): boolean {
  const localVer = localJob.version ?? 1;
  const cloudVer = cloudJob.version ?? 1;
  if (localVer !== cloudVer) {
    return localVer > cloudVer;
  }
  return (
    localJob.updatedAt > cloudJob.updatedAt ||
    (localJob.syncStatus === 'PENDING' && localJob.updatedAt >= cloudJob.updatedAt)
  );
}

async function uploadDeferredMediaIfNeeded(
  job: Job
): Promise<{ job: Job; uploaded: boolean }> {
  if (
    job.isDeleted ||
    !job.imageUrl ||
    !isLocalImageUri(job.imageUrl) ||
    !isCloudinaryConfigured()
  ) {
    return { job, uploaded: false };
  }

  try {
    const res = await uploadJobImageWithStatus(job.imageUrl);
    if (res.uploadedToCloud && res.url !== job.imageUrl) {
      const updated = await updateJob(job.id, {
        imageUrl: res.url,
        updatedAt: job.updatedAt,
        version: job.version ?? 1,
        syncStatus: 'PENDING',
      });
      return { job: updated ?? { ...job, imageUrl: res.url }, uploaded: true };
    }
  } catch (err) {
    // Poison-pill protection: if a local file:// image was deleted from disk,
    // clear the broken local path gracefully so the encrypted job text still syncs.
    if (isMissingLocalFileError(err)) {
      const cleaned = await updateJob(job.id, {
        imageUrl: undefined,
        updatedAt: job.updatedAt,
        version: job.version ?? 1,
        syncStatus: 'PENDING',
      });
      return {
        job: cleaned ?? { ...job, imageUrl: undefined },
        uploaded: false,
      };
    }
    // Transient network error: keep local URI to retry on next sync
  }
  return { job, uploaded: false };
}

/**
 * Strict Auth-Gated Push: encrypts a single local job with the signed-in Gmail's
 * derived AES-256 key and writes ONLY the encrypted envelope to `users/{uid}/jobs/{job.id}`.
 * Aborts immediately with zero network/crypto calls if unauthenticated.
 */
export async function pushJobToCloud(uid: string, job: Job): Promise<boolean> {
  const session = getAuthenticatedCloudSession();
  const db = getFirebaseFirestore();
  if (!session || session.uid !== uid || !db) return false;

  try {
    const jobRef = doc(db, 'users', session.uid, 'jobs', job.id);

    // Real Firestore deletion: remove document completely from Firestore & clean local tombstone
    if (job.isDeleted) {
      await withTimeout(deleteDoc(jobRef), 20_000, 'FIRESTORE_DELETE_TIMEOUT');
      await hardDeleteJob(job.id);
      return true;
    }

    const { job: jobWithCloudMedia } = await uploadDeferredMediaIfNeeded(job);
    const encryptedDoc = encryptJobForCloud(jobWithCloudMedia, session.email);
    await withTimeout(
      setDoc(jobRef, encryptedDoc),
      20_000,
      'FIRESTORE_WRITE_TIMEOUT'
    );
    await markJobSynced(jobWithCloudMedia.id);
    return true;
  } catch {
    return false;
  }
}

/**
 * Strict Auth-Gated Preferences Push to `users/{uid}/settings/preferences`
 * (includes themeId, reminderEnabled, monthlyGoal + LWW updatedAt).
 */
export async function pushPreferencesToCloud(
  uid: string,
  themeId: ThemeId,
  reminderEnabled: boolean,
  monthlyGoal?: number,
  updatedAt?: number,
  ambientEffectsEnabled: boolean = true
): Promise<boolean> {
  const session = getAuthenticatedCloudSession();
  const db = getFirebaseFirestore();
  if (!session || session.uid !== uid || !db) return false;

  try {
    const prefRef = doc(db, 'users', session.uid, 'settings', 'preferences');
    const ts = updatedAt && updatedAt > 0 ? updatedAt : Date.now();
    const encryptedDoc = encryptPreferencesForCloud(
      {
        themeId,
        reminderEnabled,
        ambientEffectsEnabled,
        monthlyGoal,
        defaultShifts: DEFAULT_SHIFT_PRESETS,
      },
      session.email,
      ts
    );
    await withTimeout(
      setDoc(prefRef, encryptedDoc),
      15_000,
      'FIRESTORE_PREFS_WRITE_TIMEOUT'
    );
    await setPrefsUpdatedAt(ts);
    return true;
  } catch {
    return false;
  }
}

/**
 * Deterministic Last-Write-Wins (LWW) two-way E2EE sync of user preferences
 * (`themeId`, `reminderEnabled`, `monthlyGoal`) with `users/{uid}/settings/preferences`.
 */
export async function syncPreferencesWithCloud(
  uid: string,
  prefs: {
    themeId: ThemeId;
    reminderEnabled: boolean;
    monthlyGoal: number;
    ambientEffectsEnabled: boolean;
  }
): Promise<SyncedPreferencesResult | undefined> {
  const session = getAuthenticatedCloudSession();
  const db = getFirebaseFirestore();
  if (!session || session.uid !== uid || !db) return undefined;

  const localUpdatedAt = await getPrefsUpdatedAt();
  const prefRef = doc(db, 'users', session.uid, 'settings', 'preferences');
  const prefSnap = await withTimeout(
    getDocFromServer(prefRef),
    15_000,
    'FIRESTORE_PREFS_READ_TIMEOUT'
  );
  if (prefSnap.metadata.fromCache) {
    return undefined;
  }

  if (prefSnap.exists()) {
    const remoteDoc = prefSnap.data() as Partial<EncryptedCloudPrefsDoc>;
    const remoteUpdatedAt =
      typeof remoteDoc.updatedAt === 'number' ? remoteDoc.updatedAt : 0;

    // Case A: Cloud is newer -> decrypt and apply locally
    if (remoteUpdatedAt > localUpdatedAt) {
      const decrypted = decryptPreferencesFromCloud(remoteDoc, session.email);
      if (decrypted) {
        const result: SyncedPreferencesResult = {};
        if (
          decrypted.themeId === 'sunrise' ||
          decrypted.themeId === 'emerald' ||
          decrypted.themeId === 'sky' ||
          decrypted.themeId === 'midnight'
        ) {
          await saveThemeId(decrypted.themeId);
          result.themeId = decrypted.themeId;
        }
        if (typeof decrypted.reminderEnabled === 'boolean') {
          saveReminderPreference(decrypted.reminderEnabled);
          result.reminderEnabled = decrypted.reminderEnabled;
        }
        if (typeof decrypted.ambientEffectsEnabled === 'boolean') {
          await saveAmbientEffectsEnabled(decrypted.ambientEffectsEnabled);
          result.ambientEffectsEnabled = decrypted.ambientEffectsEnabled;
        }
        if (
          typeof decrypted.monthlyGoal === 'number' &&
          Number.isFinite(decrypted.monthlyGoal) &&
          decrypted.monthlyGoal > 0
        ) {
          const safeGoal = Math.round(decrypted.monthlyGoal);
          await saveMonthlyGoal(safeGoal);
          result.monthlyGoal = safeGoal;
        }
        await setPrefsUpdatedAt(remoteUpdatedAt);
        return result;
      }
      return undefined;
    }

    // Case B: Local is newer -> push local preferences to cloud
    if (localUpdatedAt > remoteUpdatedAt) {
      await pushPreferencesToCloud(
        session.uid,
        prefs.themeId,
        prefs.reminderEnabled,
        prefs.monthlyGoal,
        localUpdatedAt,
        prefs.ambientEffectsEnabled
      );
    }
    return undefined;
  }

  // Case C: No cloud preferences yet -> push local preferences
  const ts = localUpdatedAt > 0 ? localUpdatedAt : Date.now();
  await pushPreferencesToCloud(
    session.uid,
    prefs.themeId,
    prefs.reminderEnabled,
    prefs.monthlyGoal,
    ts,
    prefs.ambientEffectsEnabled
  );
  return undefined;
}

/**
 * Strict Auth-Gated Two-Way E2EE Sync Engine (Last-Write-Wins via `updatedAt`):
 * - Aborts immediately if `getAuthenticatedCloudSession()` is `null`.
 * - Automatically uploads deferred local recruitment images to Cloudinary before E2EE push.
 * - Decrypts cloud envelopes into unencrypted local SQLite/Web for 0ms UI rendering.
 */
export async function syncAllWithCloud(
  uid: string,
  localThemeId: ThemeId,
  reminderEnabled: boolean,
  monthlyGoal: number = 6_000_000,
  ambientEffectsEnabled: boolean = true
): Promise<SyncResult> {
  const session = getAuthenticatedCloudSession();
  const db = getFirebaseFirestore();
  if (!session || session.uid !== uid || !db) {
    return {
      pulledCount: 0,
      pushedCount: 0,
      deferredImagesUploaded: 0,
      decryptionFailedCount: 0,
      failedItemCount: 0,
      syncedAt: Date.now(),
    };
  }

  // Parallel initial fetch: local SQLite + Firestore snapshot + preferences sync concurrently
  const jobsCol = collection(db, 'users', session.uid, 'jobs');
  const prefsPromise: Promise<SyncedPreferencesResult | undefined> =
    syncPreferencesWithCloud(session.uid, {
      themeId: localThemeId,
      reminderEnabled,
      monthlyGoal,
      ambientEffectsEnabled,
    }).catch(() => undefined);

  const [localJobs, snapshot] = await Promise.all([
    getAllJobsIncludingDeleted(session.uid),
    withTimeout(getDocsFromServer(jobsCol), 25_000, 'FIRESTORE_READ_TIMEOUT'),
  ]);
  // Critical offline safety guard: NEVER reconcile or delete local SQLite rows against a cache-only snapshot
  if (snapshot.metadata.fromCache) {
    throw new Error('FIRESTORE_OFFLINE_CACHE_ONLY');
  }
  const localMap = new Map<string, Job>(localJobs.map((j) => [j.id, j]));

  const cloudMap = new Map<string, Job>();
  const cloudDocIds = new Set<string>();
  let decryptionFailedCount = 0;

  snapshot.forEach((docSnap) => {
    cloudDocIds.add(docSnap.id);
    try {
      const raw = docSnap.data() as Partial<EncryptedCloudJobDoc>;
      const localMatch = localMap.get(docSnap.id);

      // Fast-path: skip AES-256 + HMAC decryption when envelope version & updatedAt already match local record
      if (
        localMatch &&
        !localMatch.isDeleted &&
        !raw.isDeleted &&
        typeof raw.updatedAt === 'number' &&
        raw.updatedAt === localMatch.updatedAt &&
        (raw.version ?? 1) === (localMatch.version ?? 1)
      ) {
        cloudMap.set(localMatch.id, localMatch);
        return;
      }

      const decrypted = decryptJobFromCloud(
        { ...raw, id: docSnap.id },
        session.email
      );
      if (decrypted) {
        cloudMap.set(decrypted.id, { ...decrypted, ownerUid: session.uid });
      } else if (raw.encryptedPayload) {
        decryptionFailedCount += 1;
      }
    } catch {
      decryptionFailedCount += 1;
    }
  });

  let pulledCount = 0;
  let pushedCount = 0;
  let deferredImagesUploaded = 0;
  let failedItemCount = 0;
  const pulledIds = new Set<string>();

  // Step 1 (Cases A & C): Pull newer or missing decrypted cloud jobs with per-item fault isolation
  for (const [id, cloudJob] of cloudMap.entries()) {
    try {
      const localJob = localMap.get(id);
      if (!localJob) {
        if (!cloudJob.isDeleted) {
          await upsertSyncedJob(cloudJob, session.uid);
          pulledIds.add(id);
          pulledCount += 1;
        }
        continue;
      }

      if (isCloudNewerThanLocal(cloudJob, localJob)) {
        await upsertSyncedJob(cloudJob, session.uid);
        pulledIds.add(id);
        pulledCount += 1;
      }
    } catch {
      failedItemCount += 1;
    }
  }

  // Step 2 (Cases B & D): Per-item fault-isolated delete propagation & bounded-parallel push (concurrency = 5)
  const pendingLocalEntries = Array.from(localMap.entries()).filter(
    ([id]) => !pulledIds.has(id)
  );
  const PUSH_CONCURRENCY = 5;
  for (let i = 0; i < pendingLocalEntries.length; i += PUSH_CONCURRENCY) {
    const batch = pendingLocalEntries.slice(i, i + PUSH_CONCURRENCY);
    await Promise.all(
      batch.map(async ([id, localJob]) => {
        try {
          const cloudJob = cloudMap.get(id);

          // Local tombstone: delete document from Firestore and clean up local row
          if (localJob.isDeleted) {
            if (cloudJob) {
              const ok = await pushJobToCloud(session.uid, localJob);
              if (ok) pushedCount += 1;
              else failedItemCount += 1;
            } else {
              await hardDeleteJob(id);
            }
            return;
          }

          // Previously synced job was truly deleted from Firestore on another device -> remove locally
          // (Guard with `cloudDocIds` so a corrupted/undecryptable cloud doc never wipes a valid local copy)
          if (!cloudJob && !cloudDocIds.has(id) && localJob.syncStatus === 'SYNCED') {
            await hardDeleteJob(id);
            pulledCount += 1;
            return;
          }

          const hasDeferredLocalImage = isLocalImageUri(localJob.imageUrl);

          const shouldPush =
            hasDeferredLocalImage ||
            (!cloudJob && localJob.syncStatus === 'PENDING') ||
            (cloudJob !== undefined &&
              isLocalNewerThanCloud(localJob, cloudJob));

          if (shouldPush) {
            const { job: readyJob, uploaded } =
              await uploadDeferredMediaIfNeeded(localJob);
            if (uploaded) deferredImagesUploaded += 1;
            const ok = await pushJobToCloud(session.uid, readyJob);
            if (ok) pushedCount += 1;
            else failedItemCount += 1;
          }
        } catch {
          failedItemCount += 1;
        }
      })
    );
  }

  // Step 3: Await the parallel preferences sync started at the beginning
  const syncedPrefs = await prefsPromise;

  return {
    pulledCount,
    pushedCount,
    deferredImagesUploaded,
    decryptionFailedCount,
    failedItemCount,
    syncedThemeId: syncedPrefs?.themeId,
    syncedPrefs,
    syncedAt: Date.now(),
  };
}
