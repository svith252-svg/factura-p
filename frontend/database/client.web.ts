import { drizzle, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import migrations from './migrations/migrations';
import * as schema from './schema';

export type AppDatabase = SqliteRemoteDatabase<typeof schema> & {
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

async function applyMigrations(database: AppDatabase): Promise<void> {
  const sqlite = database.$client;
  await sqlite.execAsync(
    'CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)',
  );

  const lastMigration = await sqlite.getFirstAsync<{ created_at: number | string }>(
    'SELECT created_at FROM "__drizzle_migrations" ORDER BY created_at DESC LIMIT 1',
    [],
  );
  const lastAppliedAt = lastMigration ? Number(lastMigration.created_at) : null;

  await sqlite.execAsync('BEGIN');
  try {
    for (const entry of migrations.journal.entries) {
      if (lastAppliedAt !== null && lastAppliedAt >= entry.when) {
        continue;
      }

      const migrationKey = `m${entry.idx.toString().padStart(4, '0')}`;
      const migration = migrations.migrations[migrationKey as keyof typeof migrations.migrations];
      if (!migration) {
        throw new Error(`Falta la migración local ${entry.tag}.`);
      }

      for (const statement of migration.split('--> statement-breakpoint')) {
        await sqlite.execAsync(statement);
      }
      await sqlite.runAsync(
        'INSERT INTO "__drizzle_migrations" ("hash", "created_at") VALUES (?, ?)',
        ['', entry.when],
      );
    }

    await sqlite.execAsync('COMMIT');
  } catch (error) {
    try {
      await sqlite.execAsync('ROLLBACK');
    } catch (rollbackError) {
      throw new AggregateError([error, rollbackError], 'Fallaron la migración local y su rollback.');
    }
    throw error;
  }
}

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
      if (!dbInstance) {
        const sqlite = await openDatabaseAsync('facturalo.db');
        const database = drizzle(
          async (query, params, method) => {
            if (method === 'run') {
              await sqlite.runAsync(query, params);
              return { rows: [] };
            }

            if (method === 'get') {
              const row = await sqlite.getFirstAsync<Record<string, unknown>>(query, params);
              return { rows: row ? Object.values(row) : [] };
            }

            const rows = await sqlite.getAllAsync<Record<string, unknown>>(query, params);
            return { rows: rows.map((row) => Object.values(row)) };
          },
          { schema },
        );
        dbInstance = Object.assign(database, { $client: sqlite });
      }

      const database = requireDb();
      await applyMigrations(database);
    })().catch((error) => {
      migrationPromise = null;
      throw error;
    });
  }
  return migrationPromise;
}
