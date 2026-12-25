import { DATA_DIR } from '$app/env/private';
import { openDatabase, type Db } from './open.ts';

let db: Db | undefined;

/** Opened on first use, so a build never touches the database. */
export const getDb = () => (db ??= openDatabase(DATA_DIR));
