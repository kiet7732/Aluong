import * as SQLite from 'expo-sqlite';

export type NativeSQLiteDatabase = SQLite.SQLiteDatabase;

export function openNativeDatabase(dbName: string): Promise<NativeSQLiteDatabase> {
  return SQLite.openDatabaseAsync(dbName);
}
