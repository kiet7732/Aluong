import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  initializeAuth,
  onAuthStateChanged,
  Persistence,
  setPersistence,
  signInWithCredential,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  Firestore,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';

type NativeGoogleSignInModule =
  typeof import('@react-native-google-signin/google-signin');

let nativeGoogleSignInConfigured = false;

function getNativeGoogleSignIn(): NativeGoogleSignInModule | null {
  if (Platform.OS === 'web') return null;
  try {
    // Lazy require so Expo Go & Web never crash when native module is absent
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@react-native-google-signin/google-signin') as NativeGoogleSignInModule;
  } catch {
    return null;
  }
}

export interface AuthUserSummary {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
}

export interface AuthenticatedCloudSession {
  uid: string;
  email: string;
}

let isLocalModeGuard = false;

export function setCloudLocalModeFlag(isLocalMode: boolean): void {
  isLocalModeGuard = isLocalMode;
}

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY?.trim() || '',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() || '',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID?.trim() || '',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim() || '',
  messagingSenderId:
    process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID?.trim() || '',
};

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

export function isFirebaseConfigured(): boolean {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.projectId &&
      !firebaseConfig.apiKey.startsWith('your_') &&
      !firebaseConfig.projectId.startsWith('your_')
  );
}

function getFirebaseApp(): FirebaseApp | null {
  if (!isFirebaseConfigured()) return null;
  if (!cachedApp) {
    cachedApp =
      getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  }
  return cachedApp;
}

export function getFirebaseAuth(): Auth | null {
  const app = getFirebaseApp();
  if (!app) return null;
  if (!cachedAuth) {
    if (Platform.OS === 'web') {
      cachedAuth = getAuth(app);
      void setPersistence(cachedAuth, browserLocalPersistence).catch(() => {});
    } else {
      try {
        type AuthPersistenceModule = {
          getReactNativePersistence?: (
            storage: typeof AsyncStorage
          ) => Persistence;
        };
        const firebaseAuthMod = require('firebase/auth') as AuthPersistenceModule;
        let getRnPersistence = firebaseAuthMod.getReactNativePersistence;
        if (typeof getRnPersistence !== 'function') {
          try {
            // Direct @firebase/auth lookup ensures RN AsyncStorage persistence even when firebase/auth wrapper omits it
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const internalAuthMod = require('@firebase/auth') as AuthPersistenceModule;
            getRnPersistence = internalAuthMod.getReactNativePersistence;
          } catch {
            // ignore
          }
        }
        if (typeof getRnPersistence === 'function') {
          cachedAuth = initializeAuth(app, {
            persistence: getRnPersistence(AsyncStorage),
          });
        } else {
          cachedAuth = getAuth(app);
        }
      } catch {
        cachedAuth = getAuth(app);
      }
    }
  }
  return cachedAuth;
}

export function getFirebaseFirestore(): Firestore | null {
  const app = getFirebaseApp();
  if (!app) return null;
  if (!cachedDb) {
    if (Platform.OS === 'web') {
      cachedDb = getFirestore(app);
    } else {
      try {
        // React Native requires long-polling to avoid WebChannel hangs/timeouts on Android
        cachedDb = initializeFirestore(app, {
          experimentalForceLongPolling: true,
        });
      } catch {
        cachedDb = getFirestore(app);
      }
    }
  }
  return cachedDb;
}

/**
 * Centralized Strict Authentication Gate for Firestore & Cloudinary.
 * Returns `{ uid, email }` ONLY when Firebase is configured, NOT in Local Mode,
 * and `auth.currentUser` has both a valid `uid` and verified `email`.
 */
export function getAuthenticatedCloudSession(): AuthenticatedCloudSession | null {
  if (!isFirebaseConfigured() || isLocalModeGuard) {
    return null;
  }
  const currentUser = getFirebaseAuth()?.currentUser;
  const uid = currentUser?.uid?.trim();
  const email = currentUser?.email?.trim();
  if (!uid || !email) {
    return null;
  }
  return { uid, email };
}

function mapUser(user: User | null): AuthUserSummary | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email ?? '',
    displayName:
      user.displayName || user.email?.split('@')[0] || 'Người dùng Google',
    photoURL: user.photoURL ?? undefined,
  };
}

export function subscribeAuthState(
  callback: (user: AuthUserSummary | null) => void
): () => void {
  try {
    const auth = getFirebaseAuth();
    if (!auth) {
      callback(null);
      return () => {};
    }
    return onAuthStateChanged(
      auth,
      (firebaseUser) => {
        callback(mapUser(firebaseUser));
      },
      () => {
        callback(null);
      }
    );
  } catch {
    callback(null);
    return () => {};
  }
}

export class GoogleAuthCancelledError extends Error {
  public readonly isCancelled = true;
  constructor() {
    super('AUTH_CANCELLED');
    this.name = 'GoogleAuthCancelledError';
  }
}

export function isAuthCancelledError(error: unknown): boolean {
  if (error instanceof GoogleAuthCancelledError) return true;
  if (
    typeof error === 'object' &&
    error !== null &&
    'isCancelled' in error &&
    Boolean((error as { isCancelled?: unknown }).isCancelled)
  ) {
    return true;
  }
  return false;
}

function mapFirebaseError(error: unknown): Error {
  if (isAuthCancelledError(error)) return error as Error;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'auth/network-request-failed':
      return new Error('Không có kết nối mạng. Vui lòng thử lại khi có Internet.');
    case 'auth/popup-closed-by-user':
      return new GoogleAuthCancelledError();
    case 'auth/popup-blocked':
      return new Error(
        'Trình duyệt đã chặn cửa sổ đăng nhập Google. Vui lòng cho phép popup và thử lại.'
      );
    case 'auth/operation-not-allowed':
      return new Error(
        'Đăng nhập Google chưa được bật trong Firebase Authentication Console.'
      );
    case 'permission-denied':
      return new Error('Tài khoản chưa có quyền truy cập dữ liệu Firestore.');
    default:
      return error instanceof Error
        ? error
        : new Error('Đăng nhập Google thất bại. Vui lòng thử lại.');
  }
}

export async function signInWithGoogle(): Promise<AuthUserSummary> {
  const auth = getFirebaseAuth();
  if (!auth) {
    throw new Error(
      'Chưa cấu hình Firebase (EXPO_PUBLIC_FIREBASE_*) trong file .env.'
    );
  }

  // Web: Firebase native popup
  if (Platform.OS === 'web') {
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      const mapped = mapUser(cred.user);
      if (!mapped) throw new Error('Đăng nhập Google thất bại.');
      return mapped;
    } catch (err) {
      throw mapFirebaseError(err);
    }
  }

  // Native Android / iOS: Official Google Sign-In SDK (Credential Manager / Play Services) -> Firebase
  const webClientId =
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || '';
  if (!webClientId) {
    throw new Error(
      'Thiếu EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID trong file .env.'
    );
  }

  const nativeGsi = getNativeGoogleSignIn();
  if (!nativeGsi?.GoogleSignin) {
    throw new Error(
      'Đăng nhập Google gốc chỉ hoạt động trên bản APK cài đặt trực tiếp (không hỗ trợ trong Expo Go).'
    );
  }

  const { GoogleSignin, statusCodes } = nativeGsi;

  try {
    if (!nativeGoogleSignInConfigured) {
      GoogleSignin.configure({
        webClientId,
        offlineAccess: false,
      });
      nativeGoogleSignInConfigured = true;
    }

    if (Platform.OS === 'android') {
      await GoogleSignin.hasPlayServices({
        showPlayServicesUpdateDialog: true,
      });
    }

    const response = await GoogleSignin.signIn();

    if (response.type === 'cancelled') {
      throw new GoogleAuthCancelledError();
    }

    const idToken = response.data?.idToken;
    if (!idToken) {
      throw new Error('Không nhận được mã xác thực (ID Token) từ Google.');
    }

    const credential = GoogleAuthProvider.credential(idToken);
    const cred = await signInWithCredential(auth, credential);
    const mapped = mapUser(cred.user);
    if (!mapped) throw new Error('Đăng nhập Google thất bại.');
    return mapped;
  } catch (err) {
    const errCode =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (
      errCode === statusCodes.SIGN_IN_CANCELLED ||
      errCode === 'SIGN_IN_CANCELLED'
    ) {
      throw new GoogleAuthCancelledError();
    }
    if (errCode === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      throw new Error(
        'Thiết bị chưa có hoặc cần cập nhật Google Play Services để đăng nhập.'
      );
    }
    throw mapFirebaseError(err);
  }
}

export async function signOutUser(): Promise<void> {
  const nativeGsi = getNativeGoogleSignIn();
  if (nativeGsi?.GoogleSignin) {
    try {
      await nativeGsi.GoogleSignin.signOut();
    } catch {
      // Ignore native sign-out error if not signed in via native SDK
    }
  }
  const auth = getFirebaseAuth();
  if (!auth) return;
  // Guard with a short timeout so offline sign-out never hangs behind Firebase's init queue
  let timerId: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      signOut(auth),
      new Promise<void>((resolve) => {
        timerId = setTimeout(resolve, 2000);
      }),
    ]);
  } catch {
    // Ignore offline sign-out errors
  } finally {
    if (timerId !== undefined) clearTimeout(timerId);
  }
}
