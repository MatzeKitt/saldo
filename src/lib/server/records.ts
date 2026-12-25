import { and, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import * as v from 'valibot';
import { INTERVALS } from '../domain/dates.ts';
import { targetsFor } from '../domain/forms.ts';
import { SEEDS } from '../domain/seeds.ts';
import { AREAS, ASSET_GROUPS, type Connection, type Kind, type State } from '../domain/types.ts';
import type { Db } from './db/open.ts';
import { asset, booking, category, connection, recurring, user } from './db/schema.ts';

export type User = typeof user.$inferSelect;

/** Tells the browser what is wrong with a change. */
export class Refused extends Error {
	constructor(
		readonly status: number,
		readonly reason: string
	) {
		super(reason);
	}
}

export const isDate = (s: string) => /^(19[5-9]|20\d)\d-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);

const id = v.pipe(v.string(), v.regex(/^[\w:.-]{1,120}$/));
const line = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(200));
const long = v.pipe(v.string(), v.trim(), v.maxLength(5000));
const date = v.pipe(v.string(), v.check(isDate));
const cents = v.pipe(v.number(), v.safeInteger(), v.minValue(-1e11), v.maxValue(1e11));

const percent = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(100));
/** Without a value of its own, the share of the category applies. */
const ownShare = v.optional(v.nullable(percent), null);

const bookingData = v.object({
	share: ownShare, date, title: line, amount: v.nullable(cents), categoryId: v.nullable(id), note: long, occasion: v.pipe(v.string(), v.trim(), v.maxLength(500)), guests: v.pipe(v.string(), v.trim(), v.maxLength(1000)), recurringId: v.nullable(id)
});
const assetData = v.object({
	share: v.optional(percent, 100), date, title: line, cost: v.pipe(cents, v.minValue(1)), years: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(50)), group: v.picklist(ASSET_GROUPS), note: long, disposed: v.nullable(date)
});
const schemas = {
	category: v.pipe(
		v.object({ name: line, area: v.picklist(AREAS), target: v.string(), share: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(100)), tag: v.pipe(v.string(), v.trim(), v.maxLength(120)) }),
		v.check((c) => targetsFor(c.area).includes(c.target))
	),
	booking: bookingData,
	asset: v.pipe(assetData, v.check((a) => !a.disposed || a.disposed >= a.date)),
	recurring: v.object({ share: ownShare, title: line, amount: cents, categoryId: id, interval: v.picklist(INTERVALS), anchor: date, next: date, note: long })
} satisfies Record<Kind, v.GenericSchema>;

export function parse<const S extends v.GenericSchema>(schema: S, data: unknown): v.InferOutput<S> {
	const result = v.safeParse(schema, data);
	if (!result.success) throw new Refused(400, 'invalid');
	return result.output;
}

export const isKind = (kind: string): kind is Kind => Object.hasOwn(schemas, kind);

const own = (db: Db, userId: string, categoryId: string) =>
	db.select().from(category).where(and(eq(category.userId, userId), eq(category.id, categoryId))).get();

function checkCategory(db: Db, userId: string, categoryId: string | null) {
	if (categoryId && !own(db, userId, categoryId)) throw new Refused(400, 'category');
}

/** For a receipt that turns out to be a purchase: the document, so it can still be opened years later. */
function originOf(db: Db, userId: string, input: unknown): { source: string; externalId: string } | undefined {
	const { bookingId } = parse(v.object({ bookingId: v.optional(id) }), input);
	if (!bookingId) return;
	const before = db.select().from(booking).where(and(eq(booking.userId, userId), eq(booking.id, bookingId))).get();
	return before?.externalId?.startsWith('document:') ? { source: before.source, externalId: before.externalId } : undefined;
}

/** Creates or replaces. Also brings back what was deleted, which is how undo works. */
export function save(db: Db, userId: string, kind: Kind, recordId: string, input: unknown, now = Date.now()) {
	const key = parse(id, recordId);
	db.transaction((tx) => {
		const t = tx as unknown as Db;
		if (kind === 'category') {
			const data = parse(schemas.category, input);
			const before = own(t, userId, key);
			if (before && before.area !== data.area && uses(t, userId, key)) throw new Refused(409, 'used');
			t.insert(category).values({ userId, id: key, ...data }).onConflictDoUpdate({ target: [category.userId, category.id], set: data }).run();
		} else if (kind === 'booking') {
			const data = parse(schemas.booking, input);
			checkCategory(t, userId, data.categoryId);
			t.insert(booking)
				.values({ userId, id: key, ...data, source: '', createdAt: now })
				.onConflictDoUpdate({ target: [booking.userId, booking.id], set: { ...data, review: false, deletedAt: null } })
				.run();
		} else if (kind === 'asset') {
			const data = parse(schemas.asset, input);
			const from = originOf(t, userId, input);
			// Only one can come from a document. Another one may be left from before it was turned into a purchase again
			if (from) t.update(asset).set({ source: '', externalId: null }).where(and(eq(asset.userId, userId), eq(asset.source, from.source), eq(asset.externalId, from.externalId), ne(asset.id, key))).run();
			t.insert(asset).values({ userId, id: key, ...data, source: '', ...from }).onConflictDoUpdate({ target: [asset.userId, asset.id], set: { ...data, deletedAt: null } }).run();
		} else {
			const data = parse(schemas.recurring, input);
			checkCategory(t, userId, data.categoryId);
			t.insert(recurring).values({ userId, id: key, ...data }).onConflictDoUpdate({ target: [recurring.userId, recurring.id], set: data }).run();
		}
	});
}

/** Whether anything still needs a category. Bookings that were deleted count too, because they can come back. */
function uses(db: Db, userId: string, categoryId: string): boolean {
	const has = (rows: unknown) => !!rows;
	return (
		has(db.select({ id: booking.id }).from(booking).where(and(eq(booking.userId, userId), eq(booking.categoryId, categoryId), isNull(booking.deletedAt))).get()) ||
		has(db.select({ id: recurring.id }).from(recurring).where(and(eq(recurring.userId, userId), eq(recurring.categoryId, categoryId))).get()) ||
		db.select().from(connection).where(and(eq(connection.userId, userId), isNull(connection.removedAt))).all().some((c) => 'categoryId' in c.config && c.config.categoryId === categoryId)
	);
}

export function remove(db: Db, userId: string, kind: Kind, recordId: string, now = Date.now()) {
	if (kind === 'booking') db.update(booking).set({ deletedAt: now }).where(and(eq(booking.userId, userId), eq(booking.id, recordId))).run();
	else if (kind === 'asset') db.update(asset).set({ deletedAt: now }).where(and(eq(asset.userId, userId), eq(asset.id, recordId))).run();
	else if (kind === 'recurring') db.delete(recurring).where(and(eq(recurring.userId, userId), eq(recurring.id, recordId))).run();
	else {
		if (uses(db, userId, recordId)) throw new Refused(409, 'used');
		// Deleted bookings that are brought back later then ask for a category again
		db.update(booking).set({ categoryId: null }).where(and(eq(booking.userId, userId), eq(booking.categoryId, recordId))).run();
		db.delete(category).where(and(eq(category.userId, userId), eq(category.id, recordId))).run();
	}
}

const importSchema = v.object({
	categories: v.pipe(v.array(v.object({ id, name: line, area: v.picklist(AREAS) })), v.maxLength(500)),
	bookings: v.pipe(v.array(v.object({ date, title: line, amount: cents, area: v.picklist(AREAS), categoryId: v.nullable(id), note: v.optional(long, ''), externalId: id })), v.maxLength(1000)),
	assets: v.pipe(v.array(v.object({ share: v.optional(percent, 100), date, title: line, cost: v.pipe(cents, v.minValue(1)), years: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(50)), note: v.optional(long, ''), externalId: id })), v.maxLength(1000))
});

/** Adds what isn't there yet, and the category where it was missing. Says how much that was. */
export function importRows(db: Db, userId: string, input: unknown, now = Date.now()): { added: number; completed: number } {
	const data = parse(importSchema, input);
	return db.transaction((tx) => {
		const t = tx as unknown as Db;
		for (const c of data.categories) {
			const target = { income: '111', expense: '183', private: 'Anlage Sonderausgaben' }[c.area];
			t.insert(category).values({ userId, ...c, target, share: 100, tag: '' }).onConflictDoNothing().run();
		}
		const known = new Set(t.select({ id: category.id }).from(category).where(eq(category.userId, userId)).all().map((c) => c.id));
		let added = 0;
		let completed = 0;
		for (const b of data.bookings) {
			if (b.categoryId && !known.has(b.categoryId)) throw new Refused(400, 'category');
			const mine = and(eq(booking.userId, userId), eq(booking.source, 'import'), isNull(booking.deletedAt), isNull(booking.categoryId));
			const isKnown = !!t.select({ id: booking.id }).from(booking).where(and(eq(booking.userId, userId), eq(booking.source, 'import'), eq(booking.externalId, b.externalId))).get();
			// Imported before as something else and still unfinished: this time, the kind was chosen right
			const other = isKnown ? undefined : t.select({ id: booking.id }).from(booking).where(and(mine, eq(booking.date, b.date), eq(booking.title, b.title), sql`abs(${booking.amount}) = ${Math.abs(b.amount)}`, sql`${booking.area} is not ${b.area}`)).get();
			if (!isKnown && !other) {
				t.insert(booking).values({ userId, id: `import:${b.externalId}`, ...b, occasion: '', guests: '', source: 'import', createdAt: now }).run();
				added++;
				continue;
			}
			completed += t.update(booking)
				.set({ area: b.area, categoryId: b.categoryId, ...(other && { amount: b.amount, externalId: b.externalId }) })
				.where(and(mine, other ? eq(booking.id, other.id) : eq(booking.externalId, b.externalId), sql`(${booking.area} is not ${b.area} or ${b.categoryId} is not null)`))
				.run().changes;
		}
		for (const a of data.assets) {
			const imported = and(eq(asset.userId, userId), eq(asset.source, 'import'));
			const before = t.select().from(asset).where(and(imported, eq(asset.externalId, a.externalId))).get();
			// The share was left out last time, or taken off the price instead of kept next to it
			const reduced = before ? undefined : t.select().from(asset).where(and(imported, isNull(asset.deletedAt), eq(asset.date, a.date), eq(asset.title, a.title), eq(asset.share, 100), eq(asset.cost, Math.round((a.cost * a.share) / 100)))).get();
			if (a.share < 100 && ((before && !before.deletedAt && before.share === 100 && before.cost === a.cost) || reduced)) {
				t.update(asset).set({ share: a.share, cost: a.cost, externalId: a.externalId }).where(and(eq(asset.userId, userId), eq(asset.id, (before ?? reduced)!.id))).run();
				completed++;
				continue;
			}
			added += t.insert(asset).values({ userId, id: `import:${a.externalId}`, ...a, group: 'office', source: 'import' }).onConflictDoNothing().run().changes;
		}
		return { added, completed };
	});
}

export function seedCategories(db: Db, userId: string, language: 'de' | 'en') {
	db.transaction((tx) => {
		for (const { name, ...c } of SEEDS) tx.insert(category).values({ userId, id: crypto.randomUUID(), name: name[language], ...c }).run();
	});
}

export function readState(db: Db, who: Pick<User, 'id' | 'name'>): State {
	const userId = who.id;
	const strip = <T extends { userId: string }>({ userId: _, ...rest }: T) => rest;
	return {
		user: { id: who.id, name: who.name },
		categories: db.select().from(category).where(eq(category.userId, userId)).all().map(strip),
		bookings: db.select().from(booking).where(and(eq(booking.userId, userId), isNull(booking.deletedAt))).orderBy(desc(booking.date), desc(booking.createdAt), desc(booking.id)).all().map(({ userId: _, deletedAt: __, ...b }) => b),
		assets: db.select().from(asset).where(and(eq(asset.userId, userId), isNull(asset.deletedAt))).orderBy(desc(asset.date), asset.id).all().map(({ userId: _, deletedAt: __, ...a }) => a),
		recurring: db.select().from(recurring).where(eq(recurring.userId, userId)).orderBy(recurring.next, recurring.id).all().map(strip),
		connections: db.select().from(connection).where(eq(connection.userId, userId)).orderBy(connection.createdAt, connection.id).all()
			.map(({ userId: _, token: __, createdAt: ___, removedAt, ...c }) => ({ ...c, secret: removedAt ? '' : c.secret, removed: !!removedAt }) as Connection)
	};
}
