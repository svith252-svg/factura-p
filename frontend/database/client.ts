import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';

import migrations from './migrations/migrations';
import * as schema from './schema';

export type AppDatabase = ExpoSQLiteDatabase<typeof schema> & {
  $client: SQLiteDatabase;
};

let dbInstance: AppDatabase | null = null;
let migrationPromise: Promise<void> | null = null;

function requireDb(): AppDatabase {
  if (!dbInstance) {
    throw new Error('La base de datos local aún no ha terminado de inicializarse.');
  }
  return dbInstance;
}

/**
 * Proxy diferido para permitir apertura asíncrona del Web Worker de SQLite en navegador
 * sin ejecutar openDatabaseSync durante la carga inicial del módulo.
 */
export const db: AppDatabase = new Proxy({} as AppDatabase, {
  get(_target, prop) {
    const instance = requireDb();
    const value = Reflect.get(instance, prop, instance);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});

export function runDatabaseMigrations(): Promise<void> {
  if (!migrationPromise) {
    migrationPromise = (async () => {
      if (Platform.OS === 'web' && typeof SharedArrayBuffer === 'undefined') {
        throw new Error(
          'El navegador requiere aislamiento de origen (COOP/COEP) y SharedArrayBuffer para ejecutar expo-sqlite en web. Recarga la página o verifica las cabeceras del servidor.'
        );
      }
      if (!dbInstance) {
        const sqlite = await openDatabaseAsync('facturalo.db');
        dbInstance = drizzle(sqlite, { schema });
      }
      await migrate(dbInstance, migrations);
    })().catch((err) => {
      migrationPromise = null;
      throw err;
    });
  }
  return migrationPromise;
}
