import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, getDocFromServer, setDoc } from 'firebase/firestore';
import {
  MOTIVATIONAL_QUOTES,
  MotivationalQuote,
} from '../constants/motivationalQuotes';
import {
  getAuthenticatedCloudSession,
  getFirebaseFirestore,
} from './firebase';

const QUOTES_CACHE_KEY = 'work_salary_quotes_cache_v1';
const LAST_QUOTE_ID_KEY = 'work_salary_last_quote_id_v1';

// Module-level singleton: stays locked for the entire app process lifetime
// until the app is killed from background/memory, then re-rolls on next cold launch.
let pinnedSessionQuote: MotivationalQuote | null = null;

function pickRandomQuote(
  pool: MotivationalQuote[],
  excludeId?: number | null
): MotivationalQuote {
  const safePool = pool.length > 0 ? pool : MOTIVATIONAL_QUOTES;
  const candidates =
    excludeId != null && safePool.length > 1
      ? safePool.filter((q) => q.id !== excludeId)
      : safePool;
  const idx = Math.floor(Math.random() * candidates.length);
  return candidates[idx] ?? safePool[0];
}

async function readStorageItem(key: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      return typeof globalThis.localStorage !== 'undefined'
        ? globalThis.localStorage.getItem(key)
        : null;
    }
    return await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
}

async function writeStorageItem(key: string, value: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof globalThis.localStorage !== 'undefined') {
        globalThis.localStorage.setItem(key, value);
      }
      return;
    }
    await AsyncStorage.setItem(key, value);
  } catch {
    // Ignore storage quota errors
  }
}

function parseQuotesArray(raw: unknown): MotivationalQuote[] {
  if (!Array.isArray(raw)) return [];
  const valid: MotivationalQuote[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as Partial<MotivationalQuote> | null;
    if (item && typeof item.text === 'string' && item.text.trim().length > 0) {
      valid.push({
        id: typeof item.id === 'number' ? item.id : i + 1,
        text: item.text.trim(),
        author:
          typeof item.author === 'string' && item.author.trim().length > 0
            ? item.author.trim()
            : undefined,
      });
    }
  }
  return valid;
}

/**
 * Synchronous getter for immediate 0ms render on first mount.
 * Locks a single random quote in memory for the whole session.
 */
export function getSessionQuoteSync(): MotivationalQuote {
  if (!pinnedSessionQuote) {
    pinnedSessionQuote = pickRandomQuote(MOTIVATIONAL_QUOTES);
  }
  return pinnedSessionQuote;
}

/**
 * Initializes the session quote once per cold app launch using the latest
 * cached Firestore dictionary (falling back to the bundled 100-quote dictionary),
 * avoiding repeating the previous session's quote.
 */
export async function loadSessionQuoteOnce(): Promise<MotivationalQuote> {
  const [cachedRaw, lastIdRaw] = await Promise.all([
    readStorageItem(QUOTES_CACHE_KEY),
    readStorageItem(LAST_QUOTE_ID_KEY),
  ]);

  let pool = MOTIVATIONAL_QUOTES;
  if (cachedRaw) {
    try {
      const parsed = parseQuotesArray(JSON.parse(cachedRaw));
      if (parsed.length > 0) {
        pool = parsed;
      }
    } catch {
      // Fall back to bundled dictionary
    }
  }

  const lastId = lastIdRaw ? Number(lastIdRaw) : null;
  if (!pinnedSessionQuote || (lastId != null && pinnedSessionQuote.id === lastId)) {
    pinnedSessionQuote = pickRandomQuote(pool, lastId);
  }
  await writeStorageItem(LAST_QUOTE_ID_KEY, String(pinnedSessionQuote.id));
  return pinnedSessionQuote;
}

/**
 * Syncs the shared 100-quote motivational dictionary at top-level Firestore path
 * `app_content/motivational_quotes` (independent of any user account).
 * - Reads & caches remote quotes locally when available (works even before sign-in).
 * - Seeds all 100 quotes once if the document doesn't exist yet and a user is signed in.
 */
export async function syncMotivationalQuotesWithFirestore(): Promise<void> {
  const db = getFirebaseFirestore();
  if (!db) return;

  try {
    const quotesRef = doc(db, 'app_content', 'motivational_quotes');
    const snap = await getDocFromServer(quotesRef);
    if (snap.metadata.fromCache) return;

    if (snap.exists()) {
      const data = snap.data() as { quotes?: unknown };
      const remoteQuotes = parseQuotesArray(data?.quotes);
      if (remoteQuotes.length > 0) {
        await writeStorageItem(QUOTES_CACHE_KEY, JSON.stringify(remoteQuotes));
        return;
      }
    }

    // Seed once to top-level `app_content/motivational_quotes` when signed in
    const session = getAuthenticatedCloudSession();
    if (!session) return;

    await setDoc(quotesRef, {
      version: 1,
      count: MOTIVATIONAL_QUOTES.length,
      updatedAt: Date.now(),
      quotes: MOTIVATIONAL_QUOTES,
    });
    await writeStorageItem(
      QUOTES_CACHE_KEY,
      JSON.stringify(MOTIVATIONAL_QUOTES)
    );
  } catch {
    // Non-fatal: app already works offline with the bundled 100 quotes
  }
}
