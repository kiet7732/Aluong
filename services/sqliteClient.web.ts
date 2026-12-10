import type * as SQLiteType from 'expo-sqlite';

export type NativeSQLiteDatabase = SQLiteType.SQLiteDatabase;

export function openNativeDatabase(
  _dbName: string
): Promise<NativeSQLiteDatabase> {
  return Promise.reject(
    new Error('SQLite native database is not used on Expo Web (uses localStorage).')
  );
}
