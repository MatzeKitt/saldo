import { and, eq, isNull } from 'drizzle-orm';
import { createHmac, timingSafeEqual } from 'node:crypto';
import * as v from 'valibot';
import { parseMoney } from '../domain/numbers.ts';
import type { ConnectionProblem, PaperlessConfig, ShopConfig } from '../domain/types.ts';
import type { Db } from './db/open.ts';
import { booking, category, connection, user } from './db/schema.ts';
import { isDate, parse, Refused } from './records.ts';
import { wallClock } from '../domain/dates.ts';

export type ConnectionRow = typeof connection.$inferSelect;

const url = v.pipe(v.string(), v.trim(), v.url(), v.regex(/^https?:\/\//i), v.maxLength(500), v.transform((s) => s.replace(/\/+$/, '')));
const base = {
	name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80)),
	url,
	secret: v.pipe(v.string(), v.regex(/^[\w-]{24,100}$/))
};
const schema = v.variant('type', [
	v.object({
		...base,
		type: v.literal('paperless'),
		/** Left empty, the one that is stored stays. */
		token: v.pipe(v.string(), v.trim(), v.maxLength(200)),
		config: v.object({ amountField: v.pipe(v.string(), v.maxLength(200)), dateField: v.pipe(v.string(), v.maxLength(200)), categoryBy: v.picklist(['tag', 'type']), direct: v.boolean() })
	}),
	v.object({ ...base, type: v.literal('woocommerce'), config: v.object({ categoryId: v.string(), countFrom: v.picklist(['processing', 'completed']), refunds: v.boolean() }) })
]);

const find = (db: Db, userId: string, id: string) =>
	db.select().from(connection).where(and(eq(connection.id, id), eq(connection.userId, userId), isNull(connection.removedAt))).get();

export function saveConnection(db: Db, userId: string, id: string, input: unknown, now = Date.now()) {
	if (!/^[a-z0-9]{12,40}$/.test(id)) throw new Refused(400, 'invalid');
	const data = parse(schema, input);
	const before = db.select().from(connection).where(eq(connection.id, id)).get();
	if (before && (before.userId !== userId || before.type !== data.type || before.removedAt)) throw new Refused(409, 'taken');
	if (data.type === 'woocommerce' && !db.select().from(category).where(and(eq(category.userId, userId), eq(category.id, data.config.categoryId), eq(category.area, 'income'))).get()) throw new Refused(400, 'category');
	let token = '';
	if (data.type === 'paperless') {
		// Otherwise a changed address would hand the stored token to another server
		token = data.token || (before?.url === data.url ? before.token : '');
		if (!token) throw new Refused(400, 'token');
	}
	const values = { type: data.type, name: data.name, url: data.url, secret: data.secret, config: data.config, token };
	db.insert(connection).values({ id, userId, createdAt: now, ...values }).onConflictDoUpdate({ target: connection.id, set: { ...values, problem: null } }).run();
}

export function removeConnection(db: Db, userId: string, id: string, now = Date.now()) {
	db.update(connection).set({ removedAt: now, token: '', secret: '', problem: null }).where(and(eq(connection.id, id), eq(connection.userId, userId))).run();
}

const same = (a: string, b: string) => {
	const x = Buffer.from(a);
	const y = Buffer.from(b);
	return x.length === y.length && timingSafeEqual(x, y);
};

const note = (db: Db, id: string, problem: ConnectionProblem | null, now: number) =>
	db.update(connection).set(problem ? { problem } : { problem: null, lastAt: now }).where(eq(connection.id, id)).run();

const active = (db: Db, type: ConnectionRow['type'], id: string) =>
	db.select().from(connection).where(and(eq(connection.id, id), eq(connection.type, type), isNull(connection.removedAt))).get();

const person = (db: Db, id: string) => db.select().from(user).where(eq(user.id, id)).get()!;
const localDate = (db: Db, userId: string, at: Date) => wallClock(at, person(db, userId).timeZone).date;

/* WooCommerce */

const orderSchema = v.object({
	id: v.number(),
	number: v.optional(v.union([v.string(), v.number()])),
	status: v.string(),
	currency: v.optional(v.string(), 'EUR'),
	total: v.string(),
	date_paid_gmt: v.nullish(v.string()),
	date_modified_gmt: v.nullish(v.string()),
	refunds: v.optional(v.array(v.object({ id: v.number(), total: v.string() })), [])
});

const utc = (s: string | null | undefined) => (s ? new Date(`${s.replace(/Z$/, '')}Z`) : null);

/** Status for the answer. WooCommerce turns a webhook off after a few errors in a row, so what is of no use is still fine. */
export function receiveOrder(db: Db, id: string, body: string, signature: string | null, now = Date.now()): number {
	const c = active(db, 'woocommerce', id);
	if (!c) return 404;
	// Saving a webhook sends this first, without a signature. It changes nothing except that the shop shows up as connected
	if (!signature && /^webhook_id=\d+$/.test(body)) {
		note(db, id, null, now);
		return 200;
	}
	if (!signature || !same(signature, createHmac('sha256', c.secret).update(body, 'utf8').digest('base64'))) return 401;
	let json: unknown;
	try {
		json = JSON.parse(body);
	} catch {
		return 400;
	}
	const result = v.safeParse(orderSchema, json);
	note(db, id, null, now);
	// Deleted orders only have an ID, and other topics look different
	if (!result.success) return 200;
	const order = result.output;
	const config = c.config as ShopConfig;
	const paid = utc(order.date_paid_gmt);
	const reached = config.countFrom === 'completed' ? ['completed'] : ['processing', 'completed'];
	const names = { de: { order: 'Bestellung', refund: 'Erstattung' }, en: { order: 'Order', refund: 'Refund' } }[person(db, c.userId).locale];
	const amountOf = (text: string) => {
		const n = Number(text);
		// Another currency needs the exchange rate of that day, which only a person can look up
		return order.currency === 'EUR' && Number.isFinite(n) ? Math.round(n * 100) : null;
	};
	const known = () => db.select().from(booking).where(and(eq(booking.userId, c.userId), eq(booking.source, id), eq(booking.externalId, `order:${order.id}`))).get();
	const insert = (externalId: string, date: string, amount: number | null, remark = '', categoryId = config.categoryId) =>
		db.insert(booking)
			.values({ userId: c.userId, id: `${id}:${externalId}`, date, title: `${externalId.startsWith('refund:') ? names.refund : names.order} ${order.number ?? order.id}`, amount, categoryId, note: remark, occasion: '', guests: '', source: id, externalId, createdAt: now })
			.onConflictDoNothing()
			.run();
	db.transaction(() => {
		const foreign = order.currency === 'EUR' ? '' : `${order.total} ${order.currency}`;
		if (paid && reached.includes(order.status)) insert(`order:${order.id}`, localDate(db, c.userId, paid), amountOf(order.total), foreign);
		if (!config.refunds) return;
		// An order that never counted has nothing to take back. One that was paid and refunded before it got here does
		if (!known() && order.refunds.length && paid && [...reached, 'refunded'].includes(order.status)) insert(`order:${order.id}`, localDate(db, c.userId, paid), amountOf(order.total), foreign);
		const original = known();
		if (!original) return;
		// The order may have been moved to another category, and the refund has to lower the same line
		for (const refund of order.refunds) {
			const amount = amountOf(refund.total);
			insert(`refund:${refund.id}`, localDate(db, c.userId, utc(order.date_modified_gmt) ?? new Date(now)), amount === null ? null : -Math.abs(amount), order.currency === 'EUR' ? '' : `${refund.total} ${order.currency}`, original.categoryId ?? undefined);
		}
	});
	return 200;
}

/* Paperless-ngx */

class PaperlessError extends Error {
	constructor(readonly problem: ConnectionProblem) {
		super(problem);
	}
}

async function get<const S extends v.GenericSchema>(address: string, token: string, path: string, shape: S): Promise<v.InferOutput<S>> {
	let response: Response;
	try {
		response = await fetch(`${address}/api/${path}`, { headers: { authorization: `Token ${token}`, accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
	} catch {
		throw new PaperlessError('unreachable');
	}
	if (response.status === 401 || response.status === 403) throw new PaperlessError('denied');
	if (!response.ok) throw new PaperlessError(response.status >= 500 ? 'unreachable' : 'unexpected');
	const result = v.safeParse(shape, await response.json().catch(() => null));
	if (!result.success) throw new PaperlessError('unexpected');
	return result.output;
}

const fieldsSchema = v.object({ results: v.array(v.object({ id: v.number(), name: v.string(), data_type: v.string() })) });
const named = v.object({ name: v.string() });
const documentSchema = v.object({
	id: v.number(),
	title: v.string(),
	created: v.string(),
	tags: v.array(v.number()),
	document_type: v.nullable(v.number()),
	custom_fields: v.optional(v.array(v.object({ field: v.number(), value: v.unknown() })), [])
});

const allFields = (address: string, token: string) => get(address, token, 'custom_fields/?page_size=1000', fieldsSchema);

/** The custom fields somebody can choose from, which also shows that address and token are right. */
export async function paperlessFields(db: Db, userId: string, input: unknown) {
	const data = parse(v.object({ url, token: v.pipe(v.string(), v.trim(), v.maxLength(200)), id: v.nullish(v.string()) }), input);
	const stored = data.id ? find(db, userId, data.id) : undefined;
	const token = data.token || (stored?.url === data.url ? stored.token : '');
	if (!token) throw new Refused(400, 'token');
	try {
		const { results } = await allFields(data.url, token);
		return {
			amount: results.filter((f) => ['monetary', 'float', 'integer', 'string'].includes(f.data_type)).map((f) => f.name),
			date: results.filter((f) => f.data_type === 'date').map((f) => f.name)
		};
	} catch (error) {
		if (error instanceof PaperlessError) throw new Refused(502, error.problem);
		throw error;
	}
}

/** The document in a webhook, whether it was set up as JSON, as a form, or only with the address of the document. */
export function documentId(body: string): number | null {
	// A single percent sign would otherwise make decoding fail
	const text = decodeURIComponent(body.replace(/\+/g, ' ').replace(/%(?![0-9a-f]{2})/gi, '%25'));
	const m = /\/documents\/(\d+)/.exec(text) ?? /\b(?:doc_id|document_id|id)["']?\s*[:=]\s*["']?(\d+)/.exec(text) ?? /^\s*(\d+)\s*$/.exec(text);
	return m ? Number(m[1]) : null;
}

/** Amounts look like EUR85.00. Another currency is left for a person to convert. */
const euros = (text: string) => (/^\s*[A-Z]{3}/.test(text) && !/^\s*EUR/.test(text) ? null : parseMoney(text.replace(/^\s*EUR/, '')));

const running = new Map<string, Promise<unknown>>();

export async function receiveDocument(db: Db, id: string, body: string, token: string | null, now = Date.now()): Promise<number> {
	const c = active(db, 'paperless', id);
	if (!c) return 404;
	if (!token || !same(token, c.secret)) return 401;
	const document = documentId(body);
	if (!document) return 400;
	// Adding and changing a document can be reported at the same moment
	const key = `${id}:${document}`;
	const work = (running.get(key) ?? Promise.resolve()).catch(() => {}).then(() => readDocument(db, c, document, now));
	running.set(key, work);
	try {
		await work;
		note(db, id, null, now);
		return 200;
	} catch (error) {
		if (!(error instanceof PaperlessError)) throw error;
		note(db, id, error.problem, now);
		// Paperless tries again later
		return 502;
	} finally {
		if (running.get(key) === work) running.delete(key);
	}
}

async function readDocument(db: Db, c: ConnectionRow, documentNumber: number, now: number) {
	const config = c.config as PaperlessConfig;
	const doc = await get(c.url, c.token, `documents/${documentNumber}/`, documentSchema);
	const fields = config.amountField || config.dateField ? (await allFields(c.url, c.token)).results : [];
	const value = (name: string) => {
		const field = name && fields.find((f) => f.name === name);
		return field ? doc.custom_fields.find((x) => x.field === field.id)?.value : undefined;
	};
	const names =
		config.categoryBy === 'type'
			? doc.document_type === null ? [] : [(await get(c.url, c.token, `document_types/${doc.document_type}/`, named)).name]
			: await Promise.all(doc.tags.map(async (t) => (await get(c.url, c.token, `tags/${t}/`, named)).name));
	const lower = new Set(names.map((n) => n.trim().toLocaleLowerCase('de')));
	const match = db.select().from(category).where(eq(category.userId, c.userId)).all().find((x) => x.tag && lower.has(x.tag.toLocaleLowerCase('de')));

	const raw = value(config.amountField);
	const amount = typeof raw === 'number' ? Math.round(raw * 100) : typeof raw === 'string' ? euros(raw) : null;
	const rawDate = value(config.dateField);
	const own = typeof rawDate === 'string' && isDate(rawDate.slice(0, 10)) ? rawDate.slice(0, 10) : null;
	const created = doc.created.slice(0, 10);
	const date = own ?? (isDate(created) ? created : localDate(db, c.userId, new Date(now)));
	const externalId = `document:${doc.id}`;
	const categoryId = match?.id ?? null;

	const before = db.select().from(booking).where(and(eq(booking.userId, c.userId), eq(booking.source, c.id), eq(booking.externalId, externalId))).get();
	if (!before) {
		db.insert(booking)
			.values({ userId: c.userId, id: `${c.id}:${externalId}`, date, title: doc.title.slice(0, 200) || externalId, amount, categoryId, review: !config.direct, note: '', occasion: '', guests: '', source: c.id, externalId, createdAt: now })
			.onConflictDoNothing()
			.run();
		return;
	}
	// Later changes only fill gaps. What a person entered in Saldo always stays
	if (before.deletedAt || (before.amount !== null && before.categoryId !== null)) return;
	db.update(booking)
		.set({ amount: before.amount ?? amount, categoryId: before.categoryId ?? categoryId })
		.where(and(eq(booking.userId, c.userId), eq(booking.id, before.id)))
		.run();
}
