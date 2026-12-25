import type { Cookies } from '@sveltejs/kit';
import { eq, lt } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import type { Db } from './db/open.ts';
import { session, user } from './db/schema.ts';

const COOKIE = 'saldo_session';
const DAY = 86_400_000;
const LIFETIME = 90 * DAY;

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

const setCookie = (cookies: Cookies, token: string, secure: boolean) =>
	cookies.set(COOKIE, token, { path: '/', httpOnly: true, sameSite: 'lax', secure, maxAge: LIFETIME / 1000 });

export function createSession(db: Db, cookies: Cookies, userId: string, secure: boolean) {
	const token = randomBytes(32).toString('base64url');
	db.delete(session).where(lt(session.expiresAt, Date.now())).run();
	db.insert(session).values({ hash: hash(token), userId, expiresAt: Date.now() + LIFETIME }).run();
	setCookie(cookies, token, secure);
}

/** Every visit extends the session, so a device in regular use never has to sign in again. */
export function readSession(db: Db, cookies: Cookies, secure: boolean) {
	const token = cookies.get(COOKIE);
	if (!token) return null;
	const row = db
		.select()
		.from(session)
		.innerJoin(user, eq(user.id, session.userId))
		.where(eq(session.hash, hash(token)))
		.get();
	if (!row || row.session.expiresAt < Date.now()) return null;
	if (row.session.expiresAt < Date.now() + LIFETIME - DAY) {
		db.update(session).set({ expiresAt: Date.now() + LIFETIME }).where(eq(session.hash, row.session.hash)).run();
		setCookie(cookies, token, secure);
	}
	return row.user;
}

export function endSession(db: Db, cookies: Cookies) {
	const token = cookies.get(COOKIE);
	if (token) db.delete(session).where(eq(session.hash, hash(token))).run();
	cookies.delete(COOKIE, { path: '/' });
}
