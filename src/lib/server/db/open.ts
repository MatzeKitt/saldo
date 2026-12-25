import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import * as schema from './schema.ts';

export function openDatabase(dir: string | null) {
	if (dir) mkdirSync(dir, { recursive: true });
	const sqlite = new Database(dir ? join(dir, 'saldo.db') : ':memory:');
	sqlite.pragma('journal_mode = WAL');
	sqlite.pragma('foreign_keys = ON');
	sqlite.pragma('busy_timeout = 5000');
	const db = drizzle(sqlite, { schema, casing: 'snake_case' });
	migrate(db, { migrationsFolder: 'drizzle' });
	return db;
}

export type Db = ReturnType<typeof openDatabase>;
