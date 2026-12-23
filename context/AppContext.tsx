import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Platform } from 'react-native';
import { buildDemoJobs } from '../constants/demoData';
import { MotivationalQuote } from '../constants/motivationalQuotes';
import { AppTheme, ThemeId, THEMES } from '../constants/themes';
import { clearImageCache, prefetchJobImages } from '../services/cloudinary';
import { clearDerivedKeyCache } from '../services/cryptoService';
import {
  adoptGuestJobsToOwner,
  clearCachedPreferences,
  countGuestJobs,
  countPendingJobsForOwner,
  createJob,
  DEFAULT_MONTHLY_GOAL,
  deleteJob,
  discardGuestJobs,
  getAllJobs,
  getAuthMode,
  getCachedAuthUser,
  getLastSyncedUid,
  getSavedMonthlyGoal,
  getSavedSalaryMasked,
  getSavedThemeId,
  initDatabase,
  loadAmbientEffectsEnabled,
  LOCAL_GUEST_UID,
  purgeJobsForOwner,
  saveAmbientEffectsEnabled,
  saveCachedAuthUser,
  saveMonthlyGoal,
  saveSalaryMasked,
  saveThemeId,
  setAuthMode,
  setLastSyncedUid,
  setPrefsUpdatedAt,
  StoredAuthMode,
  toggleJobStatus,
  updateJob,
} from '../services/database';
import {
  AuthUserSummary,
  getAuthenticatedCloudSession,
  isAuthCancelledError,
  isFirebaseConfigured,
  setCloudLocalModeFlag,
  signInWithGoogle,
  signOutUser,
  subscribeAuthState,
} from '../services/firebase';
import {
  loadReminderPreference,
  loadReminderPreferenceAsync,
  requestNotificationPermission,
  saveReminderPreference,
  syncShiftReminders,
} from '../services/notifications';
import {
  getSessionQuoteSync,
  loadSessionQuoteOnce,
  syncMotivationalQuotesWithFirestore,
} from '../services/quotesService';
import {
  pushJobToCloud,
  pushPreferencesToCloud,
  syncAllWithCloud,
} from '../services/syncService';
import {
  checkForOtaUpdate,
  downloadAndApplyOtaUpdate,
  OtaUpdateInfo,
} from '../services/updates';
import { Job, ParsedJobPreview } from '../types/job';
import { getTodayIso } from '../utils/formatters';
import { useNotification } from './NotificationContext';

export type CloudSyncState = 'idle' | 'syncing' | 'synced' | 'offline';

interface AppContextValue {
  themeId: ThemeId;
  theme: AppTheme;
  setThemeId: (id: ThemeId) => void;
  jobs: Job[];
  isLoading: boolean;
  // Derived metrics
  unpaidTotal: number;
  paidThisMonthTotal: number;
  upcomingAndActiveJobs: Job[];
  awaitingPaymentJobs: Job[];
  // Local-first CRUD actions
  refreshJobs: () => Promise<void>;
  addJob: (preview: ParsedJobPreview) => Promise<Job>;
  editJob: (
    id: string,
    updates: Partial<Omit<Job, 'id' | 'createdAt'>>
  ) => Promise<void>;
  toggleStatus: (id: string) => Promise<void>;
  markAllUnpaidAsPaid: () => Promise<void>;
  removeJob: (id: string) => Promise<void>;
  // Cloud Auth, Session Persistence & Two-Way Sync
  user: AuthUserSummary | null;
  authMode: StoredAuthMode;
  isDemoMode: boolean;
  isAuthReady: boolean;
  isCloudConfigured: boolean;
  syncState: CloudSyncState;
  lastSyncedAt: number | null;
  enterLocalMode: () => Promise<void>;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
  syncNow: () => Promise<void>;
  getPendingSyncCount: () => Promise<number>;
  signInGoogle: () => Promise<void>;
  signOutAccount: (options?: { syncBeforeSignOut?: boolean }) => Promise<void>;
  // Global sheets & modals
  selectedJob: Job | null;
  openJobDetail: (job: Job) => void;
  closeJobDetail: () => void;
  isAiSheetOpen: boolean;
  aiSheetOptions: { mode?: 'ai' | 'manual'; initialDate?: string } | null;
  openAiSheet: (options?: { mode?: 'ai' | 'manual'; initialDate?: string }) => void;
  closeAiSheet: () => void;
  isSettingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
  reminderEnabled: boolean;
  setReminderEnabled: (enabled: boolean) => void;
  ambientEffectsEnabled: boolean;
  setAmbientEffectsEnabled: (enabled: boolean) => void;
  isSalaryMasked: boolean;
  setSalaryMasked: (masked: boolean) => void;
  monthlyGoal: number;
  setMonthlyGoal: (goal: number) => void;
  todayIso: string;
  sessionQuote: MotivationalQuote;
  // OTA Updates (EAS Update)
  hasUpdateAvailable: boolean;
  availableUpdateInfo: OtaUpdateInfo | null;
  isUpdatingApp: boolean;
  applyAppUpdate: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { showNotification, showConfirm } = useNotification();
  const [themeId, setThemeIdState] = useState<ThemeId>('sunrise');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [isAiSheetOpen, setIsAiSheetOpen] = useState(false);
  const [aiSheetOptions, setAiSheetOptions] = useState<{
    mode?: 'ai' | 'manual';
    initialDate?: string;
  } | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [reminderEnabled, setReminderEnabledState] = useState(() =>
    loadReminderPreference()
  );
  const [ambientEffectsEnabled, setAmbientEffectsEnabledState] = useState(true);
  const [isSalaryMasked, setSalaryMaskedState] = useState(false);
  const [sessionQuote, setSessionQuote] = useState<MotivationalQuote>(() =>
    getSessionQuoteSync()
  );
  const [monthlyGoal, setMonthlyGoalState] = useState<number>(DEFAULT_MONTHLY_GOAL);
  const [todayIso, setTodayIso] = useState<string>(() => getTodayIso());
  const [availableUpdateInfo, setAvailableUpdateInfo] =
    useState<OtaUpdateInfo | null>(null);
  const hasUpdateAvailable = Boolean(availableUpdateInfo);
  const [isUpdatingApp, setIsUpdatingApp] = useState(false);
  const isUpdatingAppRef = useRef(false);
  const lastUpdateCheckAtRef = useRef(0);

  // Background OTA update check: runs silently after mount & when returning to foreground (5m throttle)
  useEffect(() => {
    let mounted = true;
    const runCheck = (force = false) => {
      const now = Date.now();
      if (!force && now - lastUpdateCheckAtRef.current < 5 * 60_000) return;
      lastUpdateCheckAtRef.current = now;
      void checkForOtaUpdate().then((info) => {
        if (mounted && info) {
          setAvailableUpdateInfo(info);
        }
      });
    };

    const initialTimer = setTimeout(() => runCheck(true), 2500);
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        runCheck(false);
      }
    });

    return () => {
      mounted = false;
      clearTimeout(initialTimer);
      sub.remove();
    };
  }, []);

  const applyAppUpdate = useCallback(async () => {
    if (isUpdatingAppRef.current) return;
    isUpdatingAppRef.current = true;
    setIsUpdatingApp(true);
    try {
      const status = await downloadAndApplyOtaUpdate();
      if (status === 'no-update') {
        setAvailableUpdateInfo(null);
        showNotification({
          type: 'info',
          title: 'Bạn đang dùng bản mới nhất',
          message: 'Không có bản cập nhật mới hơn vào lúc này.',
        });
      } else if (status === 'failed') {
        showNotification({
          type: 'error',
          title: 'Chưa thể cập nhật',
          message: 'Vui lòng kiểm tra kết nối mạng và thử lại sau.',
        });
      }
    } finally {
      isUpdatingAppRef.current = false;
      setIsUpdatingApp(false);
    }
  }, [showNotification]);

  // Automatically roll over `todayIso` at midnight (00:00) or when returning to the app on a new day
  useEffect(() => {
    const syncToday = () => {
      const next = getTodayIso();
      setTodayIso((prev) => (prev === next ? prev : next));
    };

    const intervalId = setInterval(syncToday, 60_000);
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        syncToday();
      }
    });

    return () => {
      clearInterval(intervalId);
      appStateSub.remove();
    };
  }, []);

  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [authMode, setAuthModeState] = useState<StoredAuthMode>(null);
  // Ephemeral Demo Account: strictly in-memory, NEVER persisted across app restarts
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [demoJobs, setDemoJobs] = useState<Job[]>([]);
  const [isFirebaseAuthChecked, setIsFirebaseAuthChecked] = useState(false);
  const [isLocalModeChecked, setIsLocalModeChecked] = useState(false);
  const [syncState, setSyncState] = useState<CloudSyncState>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const isCloudConfigured = isFirebaseConfigured();
  const isAuthReady = isFirebaseAuthChecked && isLocalModeChecked;

  const isDemoModeRef = useRef(false);
  isDemoModeRef.current = isDemoMode;
  const activeJobs = isDemoMode ? demoJobs : jobs;

  // Warm expo-image memory-disk cache in background for instant 0ms poster display
  useEffect(() => {
    if (activeJobs.length === 0) return;
    prefetchJobImages(
      activeJobs.slice(0, 12).map((j) => j.imageUrl),
      800
    );
  }, [activeJobs]);

  const userRef = useRef<AuthUserSummary | null>(null);
  userRef.current = user;
  const authModeRef = useRef<StoredAuthMode>(authMode);
  authModeRef.current = authMode;
  const themeIdRef = useRef<ThemeId>(themeId);
  themeIdRef.current = themeId;
  const reminderEnabledRef = useRef<boolean>(reminderEnabled);
  reminderEnabledRef.current = reminderEnabled;
  const ambientEffectsEnabledRef = useRef<boolean>(ambientEffectsEnabled);
  ambientEffectsEnabledRef.current = ambientEffectsEnabled;
  const monthlyGoalRef = useRef<number>(monthlyGoal);
  monthlyGoalRef.current = monthlyGoal;
  const isSyncingRef = useRef(false);
  const lastSyncCompletedAtRef = useRef(0);
  const guestPromptedUidRef = useRef<string | null>(null);
  const isSigningOutRef = useRef(false);

  const refreshJobs = useCallback(async (overrideOwnerUid?: string) => {
    const ownerUid =
      overrideOwnerUid ?? userRef.current?.uid ?? LOCAL_GUEST_UID;
    const list = await getAllJobs(ownerUid);
    setJobs(list);
  }, []);

  const runCloudSync = useCallback(
    async (uid: string, activeTheme: ThemeId, activeReminder: boolean) => {
      // Never falsely report 'synced' when offline / Firebase Auth session not yet verified
      const verifiedSession = getAuthenticatedCloudSession();
      if (!verifiedSession || verifiedSession.uid !== uid) {
        setSyncState('offline');
        return;
      }
      // Concurrency mutex: prevent overlapping bidirectional sync loops
      if (isSyncingRef.current) return;
      isSyncingRef.current = true;
      setSyncState('syncing');
      try {
        // Strict multi-account isolation: if switching Gmail accounts on the same
        // device, purge ONLY the previous Gmail uid's cached rows before pulling new uid.
        const previousUid = await getLastSyncedUid();
        if (previousUid && previousUid !== uid) {
          await purgeJobsForOwner(previousUid);
        }
        await setLastSyncedUid(uid);

        const result = await syncAllWithCloud(
          uid,
          activeTheme,
          activeReminder,
          monthlyGoalRef.current,
          ambientEffectsEnabledRef.current
        );
        if (result.syncedPrefs?.themeId) {
          setThemeIdState(result.syncedPrefs.themeId);
        }
        if (typeof result.syncedPrefs?.reminderEnabled === 'boolean') {
          setReminderEnabledState(result.syncedPrefs.reminderEnabled);
        }
        if (typeof result.syncedPrefs?.ambientEffectsEnabled === 'boolean') {
          setAmbientEffectsEnabledState(result.syncedPrefs.ambientEffectsEnabled);
        }
        if (
          typeof result.syncedPrefs?.monthlyGoal === 'number' &&
          result.syncedPrefs.monthlyGoal > 0
        ) {
          setMonthlyGoalState(result.syncedPrefs.monthlyGoal);
        }
        await refreshJobs(uid);
        lastSyncCompletedAtRef.current = result.syncedAt;
        setLastSyncedAt(result.syncedAt);
        setSyncState('synced');

        if (result.decryptionFailedCount > 0) {
          showNotification({
            type: 'warning',
            title: 'Cảnh báo giải mã E2EE',
            message:
              'Không thể giải mã một số bản ghi đám mây — đã bỏ qua an toàn các bản ghi lỗi.',
            durationMs: 5000,
          });
        } else if (result.failedItemCount > 0) {
          showNotification({
            type: 'warning',
            title: 'Đồng bộ chưa hoàn tất',
            message: `Có ${result.failedItemCount} công việc chưa đẩy được lên Firestore. Kiểm tra mạng hoặc Firestore Rules.`,
            durationMs: 5000,
          });
        }
      } catch (err) {
        setSyncState('offline');
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (code === 'permission-denied') {
          showNotification({
            type: 'error',
            title: 'Firestore từ chối quyền ghi',
            message:
              'Vui lòng cập nhật Firestore Security Rules cho phép user đã đăng nhập ghi vào users/{uid}/**.',
            durationMs: 6000,
          });
        } else if (code === 'not-found') {
          showNotification({
            type: 'error',
            title: 'Chưa khởi tạo Firestore Database',
            message:
              'Vui lòng vào Firebase Console → Firestore Database → Create database.',
            durationMs: 6000,
          });
        }
      } finally {
        isSyncingRef.current = false;
      }
    },
    [refreshJobs, showNotification]
  );

  // Initialize local DB first (Instant Local-First boot — zero empty flash for Gmail or Local users)
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await initDatabase();
        const [
          savedTheme,
          savedAuthMode,
          savedGoal,
          savedReminder,
          savedAmbientEffects,
          savedSalaryMasked,
          resolvedQuote,
          lastUid,
          cachedAuthUser,
        ] = await Promise.all([
          getSavedThemeId(),
          getAuthMode(),
          getSavedMonthlyGoal(),
          loadReminderPreferenceAsync(),
          loadAmbientEffectsEnabled(),
          getSavedSalaryMasked(),
          loadSessionQuoteOnce(),
          getLastSyncedUid(),
          getCachedAuthUser(),
        ]);
        if (mounted && savedGoal > 0) {
          setMonthlyGoalState(savedGoal);
        }
        if (mounted) {
          setReminderEnabledState(savedReminder);
          setAmbientEffectsEnabledState(savedAmbientEffects);
          setSalaryMaskedState(savedSalaryMasked);
          setSessionQuote(resolvedQuote);
        }
        if (
          mounted &&
          (savedTheme === 'sunrise' ||
            savedTheme === 'emerald' ||
            savedTheme === 'sky' ||
            savedTheme === 'midnight')
        ) {
          setThemeIdState(savedTheme);
        }
        // Hydrate cached offline session immediately so Airplane Mode / dead networks never block startup
        const offlineCloudUser: AuthUserSummary | null =
          savedAuthMode === 'CLOUD'
            ? cachedAuthUser ??
              (lastUid
                ? {
                    uid: lastUid,
                    email: '',
                    displayName: 'Tài khoản Google',
                  }
                : null)
            : null;
        // Preload the active owner's cached SQLite jobs immediately (~5ms) before Firebase Auth network check finishes
        const initialOwnerUid =
          userRef.current?.uid ??
          (savedAuthMode === 'CLOUD' && offlineCloudUser
            ? offlineCloudUser.uid
            : LOCAL_GUEST_UID);
        const existing = await getAllJobs(initialOwnerUid);
        if (mounted) {
          setJobs(existing);
          authModeRef.current = savedAuthMode;
          setAuthModeState(savedAuthMode);
          if (savedAuthMode === 'LOCAL') {
            // Local mode never needs to wait for Firebase Auth network initialization
            setIsFirebaseAuthChecked(true);
          } else if (savedAuthMode === 'CLOUD' && offlineCloudUser) {
            // Always allow offline access to previously synced server data in SQLite,
            // even if Firebase Auth emitted `null` while offline.
            if (!userRef.current) {
              userRef.current = offlineCloudUser;
              setUser(offlineCloudUser);
              setSyncState('offline');
            }
            setIsFirebaseAuthChecked(true);
          }
          setIsLocalModeChecked(true);
        }
        // Pull global `app_content/motivational_quotes` in background without blocking boot
        void syncMotivationalQuotesWithFirestore();
      } catch (err) {
        if (mounted) {
          showNotification({
            type: 'error',
            title: 'Lỗi khởi tạo bộ nhớ cục bộ',
            message:
              err instanceof Error
                ? err.message
                : 'Không thể đọc cơ sở dữ liệu thiết bị.',
          });
        }
      } finally {
        if (mounted) {
          setIsLocalModeChecked(true);
          setIsLoading(false);
        }
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  // Keep module-level Local Mode gate synchronized with React state (Demo Mode also blocks cloud)
  useEffect(() => {
    setCloudLocalModeFlag(!user || isDemoMode);
  }, [user, isDemoMode]);

  // Request system notification permission when needed & sync upcoming shift reminders
  useEffect(() => {
    if (isLoading || isDemoMode || Platform.OS === 'web') return;
    const hasSession = Boolean(user) || authMode === 'LOCAL';
    if (!hasSession) return;

    void (async () => {
      if (reminderEnabled) {
        await requestNotificationPermission();
      }
      await syncShiftReminders(jobs, reminderEnabled);
    })();
  }, [isLoading, isDemoMode, user, authMode, jobs, reminderEnabled]);

  // Subscribe to Firebase Auth state ONCE on mount & auto-sync ONLY when signed in
  useEffect(() => {
    // Safety net: if Firebase Auth stalls offline on first launch, unblock UI after 1.5s
    const authBootTimeout = setTimeout(() => {
      setIsFirebaseAuthChecked(true);
    }, 1500);

    const unsubscribe = subscribeAuthState((authUser) => {
      clearTimeout(authBootTimeout);
      // Ignore stale pre-signout emissions if user already tapped Sign Out while offline
      if (isSigningOutRef.current) {
        if (!authUser) {
          isSigningOutRef.current = false;
        }
        return;
      }
      setIsFirebaseAuthChecked(true);
      if (authUser && authUser.uid && authUser.email) {
        userRef.current = authUser;
        authModeRef.current = 'CLOUD';
        setUser(authUser);
        setCloudLocalModeFlag(false);
        setAuthModeState('CLOUD');
        void setAuthMode('CLOUD');
        void saveCachedAuthUser(authUser);

        void (async () => {
          // Load this Gmail account's own isolated local records immediately
          await refreshJobs(authUser.uid);

          // Guest Merge Protection: if LOCAL_GUEST jobs exist on this device, ask once
          const guestCount = await countGuestJobs();
          if (
            guestCount > 0 &&
            guestPromptedUidRef.current !== authUser.uid
          ) {
            guestPromptedUidRef.current = authUser.uid;
            showConfirm({
              title: 'Gộp dữ liệu lưu trên máy?',
              message: `Phát hiện ${guestCount} công việc lưu ở chế độ cục bộ trên máy. Bạn có muốn gộp và sao lưu lên tài khoản Gmail này không?`,
              confirmText: 'Gộp & Sao lưu',
              cancelText: 'Không gộp',
              onConfirm: async () => {
                await adoptGuestJobsToOwner(authUser.uid);
                await refreshJobs(authUser.uid);
                await runCloudSync(
                  authUser.uid,
                  themeIdRef.current,
                  reminderEnabledRef.current
                );
                showNotification({
                  type: 'success',
                  title: 'Đã gộp & sao lưu dữ liệu',
                  message: `Đã gộp ${guestCount} công việc vào tài khoản Gmail và đồng bộ E2EE lên Cloud.`,
                });
              },
              onCancel: async () => {
                // Safe non-destructive cancel: keep LOCAL_GUEST data untouched on device
                await runCloudSync(
                  authUser.uid,
                  themeIdRef.current,
                  reminderEnabledRef.current
                );
              },
            });
            return;
          }

          await runCloudSync(
            authUser.uid,
            themeIdRef.current,
            reminderEnabledRef.current
          );
          void syncMotivationalQuotesWithFirestore();
        })();
      } else {
        setCloudLocalModeFlag(true);
        if (authModeRef.current === 'CLOUD') {
          // NEVER kick the user out or wipe cached SQLite server data when offline / auth hasn't refreshed.
          // Stay in offline read/write mode until explicit Sign Out or online re-sync.
          setSyncState('offline');
        } else {
          setUser(null);
          setSyncState('idle');
        }
      }
    });
    return () => {
      clearTimeout(authBootTimeout);
      unsubscribe();
    };
  }, [runCloudSync, refreshJobs, showConfirm, showNotification]);

  // Auto-flush PENDING offline changes ONLY while authenticated (disabled in Local Mode)
  useEffect(() => {
    if (!user || !user.uid || !user.email) {
      return;
    }

    const triggerReconnectSync = () => {
      const activeUser = userRef.current;
      if (!activeUser || !activeUser.uid || !activeUser.email) return;
      void (async () => {
        const sinceLast = Date.now() - lastSyncCompletedAtRef.current;
        if (sinceLast < 15_000) {
          const pending = await countPendingJobsForOwner(activeUser.uid);
          if (pending === 0) return;
        }
        await runCloudSync(
          activeUser.uid,
          themeIdRef.current,
          reminderEnabledRef.current
        );
      })();
    };

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        triggerReconnectSync();
      }
    });

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('online', triggerReconnectSync);
      return () => {
        appStateSub.remove();
        window.removeEventListener('online', triggerReconnectSync);
      };
    }

    return () => {
      appStateSub.remove();
    };
  }, [user, runCloudSync]);

  const setThemeId = useCallback((id: ThemeId) => {
    themeIdRef.current = id;
    setThemeIdState(id);
    void saveThemeId(id);
    if (isDemoModeRef.current) return;
    const now = Date.now();
    void setPrefsUpdatedAt(now);
    const activeUid = userRef.current?.uid;
    if (activeUid) {
      void pushPreferencesToCloud(
        activeUid,
        id,
        reminderEnabledRef.current,
        monthlyGoalRef.current,
        now,
        ambientEffectsEnabledRef.current
      );
    }
  }, []);

  const setSalaryMasked = useCallback((masked: boolean) => {
    setSalaryMaskedState(masked);
    void saveSalaryMasked(masked);
  }, []);

  const setAmbientEffectsEnabled = useCallback((enabled: boolean) => {
    ambientEffectsEnabledRef.current = enabled;
    setAmbientEffectsEnabledState(enabled);
    if (isDemoModeRef.current) return;
    const now = Date.now();
    void saveAmbientEffectsEnabled(enabled);
    void setPrefsUpdatedAt(now);
    const activeUid = userRef.current?.uid;
    if (activeUid) {
      void pushPreferencesToCloud(
        activeUid,
        themeIdRef.current,
        reminderEnabledRef.current,
        monthlyGoalRef.current,
        now,
        enabled
      );
    }
  }, []);

  const setReminderEnabled = useCallback((enabled: boolean) => {
    reminderEnabledRef.current = enabled;
    setReminderEnabledState(enabled);
    if (isDemoModeRef.current) return;
    const now = Date.now();
    saveReminderPreference(enabled);
    void setPrefsUpdatedAt(now);
    const activeUid = userRef.current?.uid;
    if (activeUid) {
      void pushPreferencesToCloud(
        activeUid,
        themeIdRef.current,
        enabled,
        monthlyGoalRef.current,
        now,
        ambientEffectsEnabledRef.current
      );
    }
  }, []);

  const setMonthlyGoal = useCallback((goal: number) => {
    const safe = Math.max(100_000, Math.round(goal));
    monthlyGoalRef.current = safe;
    setMonthlyGoalState(safe);
    if (isDemoModeRef.current) return;
    const now = Date.now();
    void saveMonthlyGoal(safe);
    void setPrefsUpdatedAt(now);
    const activeUid = userRef.current?.uid;
    if (activeUid) {
      void pushPreferencesToCloud(
        activeUid,
        themeIdRef.current,
        reminderEnabledRef.current,
        safe,
        now,
        ambientEffectsEnabledRef.current
      );
    }
  }, []);

  const backgroundPushJob = useCallback(
    (job: Job) => {
      if (isDemoModeRef.current) return;
      const activeUid = userRef.current?.uid;
      if (!activeUid) return;
      const verifiedSession = getAuthenticatedCloudSession();
      if (!verifiedSession || verifiedSession.uid !== activeUid) {
        setSyncState('offline');
        return;
      }
      setSyncState('syncing');
      void pushJobToCloud(activeUid, job).then((ok) => {
        if (ok) {
          setLastSyncedAt(Date.now());
          setSyncState('synced');
          if (!job.isDeleted) {
            setJobs((curr) =>
              curr.map((j) =>
                j.id === job.id ? { ...j, syncStatus: 'SYNCED' } : j
              )
            );
          }
        } else {
          setSyncState('offline');
        }
      });
    },
    []
  );

  const addJob = useCallback(
    async (preview: ParsedJobPreview) => {
      if (isDemoModeRef.current) {
        const now = Date.now();
        const today = getTodayIso();
        const created: Job = {
          ...preview,
          id: `demo-job-${now}-${Math.random().toString(36).slice(2, 6)}`,
          paidAt:
            preview.status === 'PAID'
              ? preview.paidAt ||
                (preview.endDate < today ? preview.endDate : today)
              : undefined,
          createdAt: new Date(now).toISOString(),
          updatedAt: now,
          syncStatus: 'SYNCED',
        };
        setDemoJobs((curr) => [created, ...curr]);
        return created;
      }
      const activeOwnerUid = userRef.current?.uid ?? LOCAL_GUEST_UID;
      const created = await createJob(preview, activeOwnerUid);
      setJobs((curr) =>
        [created, ...curr.filter((j) => j.id !== created.id)].sort((a, b) => {
          const d = b.startDate.localeCompare(a.startDate);
          return d !== 0 ? d : b.updatedAt - a.updatedAt;
        })
      );
      backgroundPushJob(created);
      return created;
    },
    [backgroundPushJob]
  );

  const editJob = useCallback(
    async (id: string, updates: Partial<Omit<Job, 'id' | 'createdAt'>>) => {
      if (isDemoModeRef.current) {
        const today = getTodayIso();
        setDemoJobs((curr) =>
          curr.map((j) => {
            if (j.id !== id) return j;
            const nextStatus = updates.status ?? j.status;
            const nextPaidAt =
              nextStatus === 'PAID'
                ? updates.paidAt ?? (j.status !== 'PAID' ? today : j.paidAt)
                : undefined;
            return {
              ...j,
              ...updates,
              status: nextStatus,
              paidAt: nextPaidAt,
              updatedAt: Date.now(),
            };
          })
        );
        return;
      }
      const updated = await updateJob(id, updates);
      if (updated) {
        setJobs((curr) =>
          curr
            .map((j) => (j.id === id ? updated : j))
            .sort((a, b) => {
              const d = b.startDate.localeCompare(a.startDate);
              return d !== 0 ? d : b.updatedAt - a.updatedAt;
            })
        );
        backgroundPushJob(updated);
      }
    },
    [backgroundPushJob]
  );

  const toggleStatus = useCallback(
    async (id: string) => {
      if (isDemoModeRef.current) {
        const today = getTodayIso();
        setDemoJobs((curr) =>
          curr.map((j) => {
            if (j.id !== id) return j;
            const nextStatus = j.status === 'PAID' ? 'UNPAID' : 'PAID';
            return {
              ...j,
              status: nextStatus,
              paidAt: nextStatus === 'PAID' ? today : undefined,
              updatedAt: Date.now(),
            };
          })
        );
        return;
      }
      // Instant optimistic UI toggle (0ms feedback), then persist to SQLite & push to Cloud
      const today = getTodayIso();
      setJobs((curr) =>
        curr.map((j) => {
          if (j.id !== id) return j;
          const nextStatus = j.status === 'PAID' ? 'UNPAID' : 'PAID';
          return {
            ...j,
            status: nextStatus,
            paidAt: nextStatus === 'PAID' ? today : undefined,
            updatedAt: Date.now(),
          };
        })
      );
      try {
        const updated = await toggleJobStatus(id);
        if (updated) {
          setJobs((curr) => curr.map((j) => (j.id === id ? updated : j)));
          backgroundPushJob(updated);
        } else {
          await refreshJobs();
        }
      } catch {
        await refreshJobs();
      }
    },
    [refreshJobs, backgroundPushJob]
  );

  const markAllUnpaidAsPaid = useCallback(async () => {
    const today = getTodayIso();
    if (isDemoModeRef.current) {
      const now = Date.now();
      setDemoJobs((curr) =>
        curr.map((j) =>
          j.status === 'UNPAID' && j.endDate < today
            ? { ...j, status: 'PAID', paidAt: today, updatedAt: now }
            : j
        )
      );
      return;
    }
    const activeOwnerUid = userRef.current?.uid ?? LOCAL_GUEST_UID;
    const current = await getAllJobs(activeOwnerUid);
    // Only settle finished (past) unpaid jobs — never mark future/in-progress jobs as paid
    const unpaid = current.filter(
      (j) => j.status === 'UNPAID' && j.endDate < today
    );
    const updatedList: Job[] = [];
    for (const job of unpaid) {
      const updated = await updateJob(job.id, { status: 'PAID' });
      if (updated) updatedList.push(updated);
    }
    await refreshJobs(activeOwnerUid);
    if (userRef.current?.uid && updatedList.length > 0) {
      const verifiedSession = getAuthenticatedCloudSession();
      if (!verifiedSession || verifiedSession.uid !== activeOwnerUid) {
        setSyncState('offline');
        return;
      }
      setSyncState('syncing');
      void (async () => {
        const CONCURRENCY = 5;
        let allOk = true;
        for (let i = 0; i < updatedList.length; i += CONCURRENCY) {
          const batch = updatedList.slice(i, i + CONCURRENCY);
          const results = await Promise.all(
            batch.map((u) => pushJobToCloud(activeOwnerUid, u))
          );
          if (!results.every(Boolean)) allOk = false;
        }
        if (allOk) {
          setLastSyncedAt(Date.now());
          setSyncState('synced');
        } else {
          setSyncState('offline');
        }
        void refreshJobs(activeOwnerUid);
      })();
    }
  }, [refreshJobs, backgroundPushJob]);

  const removeJob = useCallback(
    async (id: string) => {
      if (isDemoModeRef.current) {
        setSelectedJobId((curr) => (curr === id ? null : curr));
        setDemoJobs((curr) => curr.filter((j) => j.id !== id));
        return;
      }
      // Instant optimistic removal from UI (0ms), then persist & delete on Firestore
      setSelectedJobId((curr) => (curr === id ? null : curr));
      setJobs((curr) => curr.filter((j) => j.id !== id));
      try {
        const tombstoned = await deleteJob(id);
        if (tombstoned) {
          backgroundPushJob(tombstoned);
        } else {
          await refreshJobs();
        }
      } catch {
        await refreshJobs();
      }
    },
    [refreshJobs, backgroundPushJob]
  );

  const syncNow = useCallback(async () => {
    if (isDemoModeRef.current) return;
    const activeUid = userRef.current?.uid;
    if (!activeUid) return;
    const verifiedSession = getAuthenticatedCloudSession();
    if (!verifiedSession || verifiedSession.uid !== activeUid) {
      setSyncState('offline');
      showConfirm({
        title: 'Phiên Google đang ngoại tuyến',
        message:
          'Không thể đồng bộ do chưa có mạng hoặc phiên Google cần xác thực lại. Bạn muốn đăng nhập lại Google để đồng bộ ngay không? (Mọi dữ liệu trên máy được giữ nguyên.)',
        confirmText: 'Đăng nhập & Đồng bộ',
        cancelText: 'Để sau',
        onConfirm: async () => {
          try {
            const signedIn = await signInWithGoogle();
            await saveCachedAuthUser(signedIn);
            await setLastSyncedUid(signedIn.uid);
            userRef.current = signedIn;
            authModeRef.current = 'CLOUD';
            setUser(signedIn);
            setAuthModeState('CLOUD');
            await setAuthMode('CLOUD');
            await runCloudSync(
              signedIn.uid,
              themeIdRef.current,
              reminderEnabledRef.current
            );
          } catch (err) {
            if (isAuthCancelledError(err)) return;
            showNotification({
              type: 'error',
              title: 'Chưa thể xác thực Google',
              message:
                err instanceof Error
                  ? err.message
                  : 'Vui lòng kiểm tra kết nối mạng và thử lại.',
            });
          }
        },
      });
      return;
    }
    await runCloudSync(activeUid, themeId, reminderEnabled);
  }, [runCloudSync, themeId, reminderEnabled, showConfirm, showNotification]);

  const getPendingSyncCount = useCallback(async () => {
    const activeUid = userRef.current?.uid;
    if (!activeUid) return 0;
    return countPendingJobsForOwner(activeUid);
  }, []);

  const enterLocalMode = useCallback(async () => {
    isDemoModeRef.current = false;
    authModeRef.current = 'LOCAL';
    setIsDemoMode(false);
    setDemoJobs([]);
    setAuthModeState('LOCAL');
    await setAuthMode('LOCAL');
    await refreshJobs(LOCAL_GUEST_UID);
  }, [refreshJobs]);

  const enterDemoMode = useCallback(() => {
    // Strictly ephemeral in-memory session: NEVER calls setAuthMode or writes to storage
    isDemoModeRef.current = true;
    setSelectedJobId(null);
    setDemoJobs(buildDemoJobs());
    setIsDemoMode(true);
    setCloudLocalModeFlag(true);
  }, []);

  const exitDemoMode = useCallback(() => {
    isDemoModeRef.current = false;
    setIsDemoMode(false);
    setDemoJobs([]);
    setSelectedJobId(null);
    setIsSettingsOpen(false);
  }, []);

  const signInGoogle = useCallback(async () => {
    isSigningOutRef.current = false;
    const signedIn = await signInWithGoogle();
    await saveCachedAuthUser(signedIn);
    await setLastSyncedUid(signedIn.uid);
    userRef.current = signedIn;
    authModeRef.current = 'CLOUD';
    isDemoModeRef.current = false;
    setIsDemoMode(false);
    setDemoJobs([]);
    setAuthModeState('CLOUD');
    await setAuthMode('CLOUD');
  }, []);

  const signOutAccount = useCallback(
    async (options?: { syncBeforeSignOut?: boolean }) => {
      if (isDemoModeRef.current) {
        isDemoModeRef.current = false;
        setIsDemoMode(false);
        setDemoJobs([]);
        setSelectedJobId(null);
        setIsSettingsOpen(false);
        return;
      }

      isSigningOutRef.current = true;
      const activeUid = userRef.current?.uid;
      if (activeUid) {
        if (options?.syncBeforeSignOut) {
          await runCloudSync(
            activeUid,
            themeIdRef.current,
            reminderEnabledRef.current
          );
        }
        // Clean Sign-Out Data Wipe: purge ALL local records belonging to this uid
        await purgeJobsForOwner(activeUid);
      }

      await signOutUser();
      clearDerivedKeyCache();
      clearImageCache();
      void syncShiftReminders([], false);
      await clearCachedPreferences();
      await setAuthMode(null);

      // Reset all in-memory state cleanly to LOCAL_GUEST / empty
      guestPromptedUidRef.current = null;
      lastSyncCompletedAtRef.current = 0;
      userRef.current = null;
      authModeRef.current = null;
      setUser(null);
      setJobs([]);
      setAuthModeState(null);
      setAmbientEffectsEnabledState(true);
      setSyncState('idle');
      setLastSyncedAt(null);
      setMonthlyGoalState(DEFAULT_MONTHLY_GOAL);
      setSelectedJobId(null);
      setIsSettingsOpen(false);
    },
    [runCloudSync]
  );

  const selectedJob = useMemo(
    () => activeJobs.find((j) => j.id === selectedJobId) ?? null,
    [activeJobs, selectedJobId]
  );

  const currentMonthPrefix = todayIso.slice(0, 7);

  const unpaidTotal = useMemo(
    () =>
      activeJobs
        .filter((j) => j.status === 'UNPAID')
        .reduce((sum, j) => sum + j.grandTotal, 0),
    [activeJobs]
  );

  // Count paid salary in the month it was actually received (`paidAt`), falling back to work date for legacy records
  const paidThisMonthTotal = useMemo(
    () =>
      activeJobs
        .filter((j) => {
          if (j.status !== 'PAID') return false;
          if (j.paidAt) return j.paidAt.startsWith(currentMonthPrefix);
          return (
            j.startDate.startsWith(currentMonthPrefix) ||
            j.endDate.startsWith(currentMonthPrefix)
          );
        })
        .reduce((sum, j) => sum + j.grandTotal, 0),
    [activeJobs, currentMonthPrefix]
  );

  const upcomingAndActiveJobs = useMemo(
    () =>
      activeJobs
        .filter((j) => j.endDate >= todayIso)
        .sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [activeJobs, todayIso]
  );

  // Only finished (past) unpaid jobs belong in "Đang chờ nhận lương" (oldest first)
  const awaitingPaymentJobs = useMemo(
    () =>
      activeJobs
        .filter((j) => j.status === 'UNPAID' && j.endDate < todayIso)
        .sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [activeJobs, todayIso]
  );

  const openJobDetail = useCallback((job: Job) => setSelectedJobId(job.id), []);
  const closeJobDetail = useCallback(() => setSelectedJobId(null), []);
  const openAiSheet = useCallback(
    (options?: { mode?: 'ai' | 'manual'; initialDate?: string }) => {
      if (
        options &&
        typeof options === 'object' &&
        ('mode' in options || 'initialDate' in options)
      ) {
        setAiSheetOptions({
          mode: options.mode,
          initialDate: options.initialDate,
        });
      } else {
        setAiSheetOptions(null);
      }
      setIsAiSheetOpen(true);
    },
    []
  );
  const closeAiSheet = useCallback(() => {
    setIsAiSheetOpen(false);
    setAiSheetOptions(null);
  }, []);
  const openSettings = useCallback(() => setIsSettingsOpen(true), []);
  const closeSettings = useCallback(() => setIsSettingsOpen(false), []);

  const value = useMemo<AppContextValue>(
    () => ({
      themeId,
      theme: THEMES[themeId],
      setThemeId,
      jobs: activeJobs,
      isLoading,
      unpaidTotal,
      paidThisMonthTotal,
      upcomingAndActiveJobs,
      awaitingPaymentJobs,
      refreshJobs,
      addJob,
      editJob,
      toggleStatus,
      markAllUnpaidAsPaid,
      removeJob,
      user,
      authMode,
      isDemoMode,
      isAuthReady,
      isCloudConfigured,
      syncState,
      lastSyncedAt,
      enterLocalMode,
      enterDemoMode,
      exitDemoMode,
      syncNow,
      getPendingSyncCount,
      signInGoogle,
      signOutAccount,
      selectedJob,
      openJobDetail,
      closeJobDetail,
      isAiSheetOpen,
      aiSheetOptions,
      openAiSheet,
      closeAiSheet,
      isSettingsOpen,
      openSettings,
      closeSettings,
      reminderEnabled,
      setReminderEnabled,
      ambientEffectsEnabled,
      setAmbientEffectsEnabled,
      isSalaryMasked,
      setSalaryMasked,
      monthlyGoal,
      setMonthlyGoal,
      todayIso,
      sessionQuote,
      hasUpdateAvailable,
      availableUpdateInfo,
      isUpdatingApp,
      applyAppUpdate,
    }),
    [
      themeId,
      setThemeId,
      activeJobs,
      isLoading,
      unpaidTotal,
      paidThisMonthTotal,
      upcomingAndActiveJobs,
      awaitingPaymentJobs,
      refreshJobs,
      addJob,
      editJob,
      toggleStatus,
      markAllUnpaidAsPaid,
      removeJob,
      user,
      authMode,
      isDemoMode,
      isAuthReady,
      isCloudConfigured,
      syncState,
      lastSyncedAt,
      enterLocalMode,
      enterDemoMode,
      exitDemoMode,
      syncNow,
      getPendingSyncCount,
      signInGoogle,
      signOutAccount,
      selectedJob,
      openJobDetail,
      closeJobDetail,
      isAiSheetOpen,
      aiSheetOptions,
      openAiSheet,
      closeAiSheet,
      isSettingsOpen,
      openSettings,
      closeSettings,
      reminderEnabled,
      setReminderEnabled,
      ambientEffectsEnabled,
      setAmbientEffectsEnabled,
      isSalaryMasked,
      setSalaryMasked,
      monthlyGoal,
      setMonthlyGoal,
      todayIso,
      sessionQuote,
      hasUpdateAvailable,
      availableUpdateInfo,
      isUpdatingApp,
      applyAppUpdate,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
