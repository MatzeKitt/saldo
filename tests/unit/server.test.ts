import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { report } from '../../src/lib/domain/report.ts';
import type { PaperlessConfig, ShopConfig, State } from '../../src/lib/domain/types.ts';
import { documentId, importOrders, paperlessFields, receiveDocument, receiveOrder, removeConnection, saveConnection } from '../../src/lib/server/connections.ts';
import { openDatabase, type Db } from '../../src/lib/server/db/open.ts';
import { booking, user } from '../../src/lib/server/db/schema.ts';
import { importRows, readState, remove, save, seedCategories } from '../../src/lib/server/records.ts';
import { runSchedule } from '../../src/lib/server/scheduler.ts';

let db: Db;
const state = (id = 'u'): State => readState(db, { id, name: id });
const categoryId = (name: string, id = 'u') => state(id).categories.find((c) => c.name === name)!.id;
const refused = (reason: string) => expect.objectContaining({ reason });

beforeEach(() => {
	db = openDatabase(null);
	db.insert(user).values([{ id: 'u', name: 'U', createdAt: 0 }, { id: 'other', name: 'O', createdAt: 0 }]).run();
	seedCategories(db, 'u', 'de');
	seedCategories(db, 'other', 'de');
});

const data = (b = {}) => ({ date: '2026-12-18', title: 'Restaurant', amount: 8500, categoryId: categoryId('Bewirtung'), note: '', occasion: '', guests: '', recurringId: null, ...b });

describe('records', () => {
	test('belong to one person', () => {
		save(db, 'u', 'booking', 'b1', data());
		expect(state().bookings).toHaveLength(1);
		expect(state('other').bookings).toHaveLength(0);
		save(db, 'other', 'booking', 'b1', data({ title: 'Mine', categoryId: null }));
		remove(db, 'other', 'booking', 'b1');
		expect(state().bookings[0].title).toBe('Restaurant');
		expect(() => save(db, 'u', 'booking', 'b2', data({ categoryId: categoryId('Bewirtung', 'other') }))).toThrow(refused('category'));
	});
	test('nonsense is refused', () => {
		for (const bad of [{ date: '2026-02-30' }, { date: 'x' }, { title: ' ' }, { amount: 1.5 }, { amount: '5' }]) expect(() => save(db, 'u', 'booking', 'b', data(bad))).toThrow(refused('invalid'));
		expect(() => save(db, 'u', 'category', 'c', { name: 'X', area: 'income', target: '228', share: 100, tag: '' })).toThrow(refused('invalid'));
		expect(() => save(db, 'u', 'asset', 'a', { date: '2026-02-01', title: 'X', cost: 100, years: 3, group: 'office', note: '', disposed: '2026-01-01' })).toThrow(refused('invalid'));
	});
	test('deleting can be undone', () => {
		save(db, 'u', 'booking', 'b1', data());
		remove(db, 'u', 'booking', 'b1');
		expect(state().bookings).toHaveLength(0);
		save(db, 'u', 'booking', 'b1', data());
		expect(state().bookings).toHaveLength(1);
	});
	test('a category in use stays and keeps its side', () => {
		const id = categoryId('Bewirtung');
		save(db, 'u', 'booking', 'b1', data());
		expect(() => remove(db, 'u', 'category', id)).toThrow(refused('used'));
		expect(() => save(db, 'u', 'category', id, { name: 'X', area: 'income', target: '111', share: 100, tag: '' })).toThrow(refused('used'));
		remove(db, 'u', 'booking', 'b1');
		remove(db, 'u', 'category', id);
		expect(state().categories.some((c) => c.id === id)).toBe(false);
	});
	test('importing twice adds nothing, not even what was deleted since', () => {
		const rows = { categories: [{ id: 'new', name: 'Neu', area: 'expense' }], bookings: [{ date: '2025-01-03', title: 'Hosting', amount: 3890, area: 'expense', categoryId: 'new', externalId: 'x1' }], assets: [{ date: '2025-02-01', title: 'Kamera', cost: 168_000, years: 7, externalId: 'x2' }] };
		expect(importRows(db, 'u', rows)).toEqual({ added: 2, completed: 0 });
		remove(db, 'u', 'booking', 'import:x1');
		expect(importRows(db, 'u', rows)).toEqual({ added: 0, completed: 0 });
		expect(state().bookings).toHaveLength(0);
		expect(state().assets[0]).toMatchObject({ title: 'Kamera', years: 7, source: 'import' });
	});
});

describe('importing again', () => {
	const send = (b = {}) => importRows(db, 'u', { categories: [], assets: [], bookings: [{ date: '2023-01-31', title: 'Kunde', amount: 5000, area: 'income', categoryId: null, externalId: 'y', ...b }] });
	test('completes what had no category', () => {
		expect(send()).toEqual({ added: 1, completed: 0 });
		expect(state().bookings[0]).toMatchObject({ area: 'income', categoryId: null });
		expect(send()).toEqual({ added: 0, completed: 0 });
		expect(send({ categoryId: categoryId('Aufträge') })).toEqual({ added: 0, completed: 1 });
		expect(report(state(), 2023).income).toBe(5000);
	});
	test('corrects the kind instead of adding everything again', () => {
		send({ area: 'expense', externalId: 'e1' });
		send({ area: 'expense', externalId: 'e2' });
		expect(send({ externalId: 'i1', categoryId: categoryId('Aufträge') })).toEqual({ added: 0, completed: 1 });
		expect(send({ externalId: 'i2', categoryId: categoryId('Aufträge') })).toEqual({ added: 0, completed: 1 });
		expect(state().bookings.map((b) => b.area)).toEqual(['income', 'income']);
		// What is finished stays what it is, so this is a different booking
		expect(send({ area: 'expense', externalId: 'e3' })).toEqual({ added: 1, completed: 0 });
		expect(send({ externalId: 'i1', categoryId: categoryId('Aufträge') })).toEqual({ added: 0, completed: 0 });
	});
	test('also from before the kind was remembered, but never over a choice or a deletion', () => {
		send();
		db.run("update booking set area = null");
		expect(send()).toEqual({ added: 0, completed: 1 });
		send({ categoryId: categoryId('Aufträge') });
		expect(send({ categoryId: categoryId('Verkäufe') })).toEqual({ added: 0, completed: 0 });
		expect(state().bookings[0].categoryId).toBe(categoryId('Aufträge'));
		remove(db, 'u', 'booking', 'import:y');
		expect(send({ categoryId: categoryId('Verkäufe') })).toEqual({ added: 0, completed: 0 });
		expect(state().bookings).toHaveLength(0);
	});
});

describe('importing a share', () => {
	const send = (a = {}) => importRows(db, 'u', { categories: [], bookings: [], assets: [{ date: '2023-08-10', title: 'iPad', cost: 100_000, share: 100, years: 3, externalId: 'full', ...a }] });
	const stored = () => state().assets.map((a) => [a.cost, a.share]);
	test('adds it to a purchase that came without', () => {
		send();
		expect(send({ share: 70 })).toEqual({ added: 0, completed: 1 });
		expect(send({ share: 70 })).toEqual({ added: 0, completed: 0 });
		expect(stored()).toEqual([[100_000, 70]]);
	});
	test('puts back the price it was taken off from', () => {
		send({ cost: 70_000, externalId: 'reduced' });
		expect(send({ share: 70 })).toEqual({ added: 0, completed: 1 });
		expect(stored()).toEqual([[100_000, 70]]);
		remove(db, 'u', 'asset', state().assets[0].id);
		expect(send({ share: 70 })).toEqual({ added: 0, completed: 0 });
		expect(stored()).toEqual([]);
	});
});

describe('recurring payments', () => {
	test('pass on their share', () => {
		save(db, 'u', 'recurring', 'p', { title: 'Handy', amount: 3000, share: 40, categoryId: categoryId('Internet und Telefon'), interval: 'monthly', anchor: '2026-11-01', next: '2026-11-01', note: '' });
		runSchedule(db, new Date('2026-12-05T12:00:00Z'));
		expect(state().bookings.map((b) => b.share)).toEqual([40, 40]);
		expect(report(state(), 2026).expense).toBe(2400);
		expect(() => save(db, 'u', 'booking', 'b', data({ share: 0 }))).toThrow(refused('invalid'));
		expect(() => save(db, 'u', 'booking', 'b', data({ share: 101 }))).toThrow(refused('invalid'));
	});
	test('are booked on their day, caught up on, and never twice', () => {
		save(db, 'u', 'recurring', 'r', { title: 'Hosting', amount: 3890, categoryId: categoryId('Hosting und Software'), interval: 'monthly', anchor: '2026-10-31', next: '2026-10-31', note: '' });
		runSchedule(db, new Date('2026-10-30T22:30:00Z'));
		expect(state().bookings).toHaveLength(0);
		// Already the 31st in Berlin
		runSchedule(db, new Date('2026-10-30T23:30:00Z'));
		expect(state().bookings.map((b) => b.date)).toEqual(['2026-10-31']);
		remove(db, 'u', 'booking', 'r:2026-10-31');
		runSchedule(db, new Date('2027-01-05T12:00:00Z'));
		runSchedule(db, new Date('2027-01-05T12:00:00Z'));
		expect(state().bookings.map((b) => b.date)).toEqual(['2026-12-31', '2026-11-30']);
		expect(state().recurring[0].next).toBe('2027-01-31');
	});
});

const SECRET = 's'.repeat(48);
const shop = (config: Partial<ShopConfig> = {}, id = 'a'.repeat(16), name = 'Plugin-Shop') => {
	saveConnection(db, 'u', id, { type: 'woocommerce', name, url: 'https://shop.example.com/', secret: SECRET, config: { categoryId: categoryId('Verkäufe'), countFrom: 'processing', refunds: true, ...config } });
	return id;
};
const order = (o = {}) => ({ id: 17, number: '17', status: 'processing', currency: 'EUR', total: '49.00', date_paid_gmt: '2026-12-31T23:30:00', date_modified_gmt: '2027-01-08T10:00:00', refunds: [], ...o });
const send = (id: string, o: unknown, secret = SECRET) => {
	const body = JSON.stringify(o);
	return receiveOrder(db, id, body, createHmac('sha256', secret).update(body).digest('base64'));
};

describe('WooCommerce', () => {
	test('an order becomes income on the day it was paid, in local time', () => {
		const id = shop();
		expect(send(id, order())).toBe(200);
		expect(state().bookings).toEqual([expect.objectContaining({ title: 'Bestellung 17', amount: 4900, date: '2027-01-01', source: id, categoryId: categoryId('Verkäufe') })]);
		expect(state().connections[0]).toMatchObject({ url: 'https://shop.example.com', problem: null, lastAt: expect.any(Number) });
	});
	test('every report after the first changes nothing', () => {
		const id = shop();
		send(id, order());
		save(db, 'u', 'booking', state().bookings[0].id, data({ title: 'Renamed', amount: 4900 }));
		send(id, order({ status: 'completed' }));
		expect(state().bookings.map((b) => b.title)).toEqual(['Renamed']);
		remove(db, 'u', 'booking', state().bookings[0].id);
		send(id, order());
		expect(state().bookings).toHaveLength(0);
	});
	test('two shops may use the same order number', () => {
		const a = shop();
		const b = shop({}, 'b'.repeat(16), 'Theme-Shop');
		send(a, order());
		send(b, order({ total: '89.00' }));
		expect(state().bookings.map((x) => x.amount).sort()).toEqual([4900, 8900]);
	});
	test('only signed reports count, and only for this shop', () => {
		const id = shop();
		expect(send(id, order(), 'wrong')).toBe(401);
		expect(receiveOrder(db, id, JSON.stringify(order()), null)).toBe(401);
		expect(send('c'.repeat(16), order())).toBe(404);
		expect(state().bookings).toHaveLength(0);
	});
	test('the test when a webhook is saved is answered', () => {
		const id = shop();
		expect(receiveOrder(db, id, 'webhook_id=12', null)).toBe(200);
		expect(state().connections[0].lastAt).not.toBeNull();
		expect(state().bookings).toHaveLength(0);
	});
	test('unpaid, canceled, and deleted orders are left out without an error', () => {
		const id = shop();
		for (const o of [order({ date_paid_gmt: null, status: 'pending' }), order({ status: 'cancelled' }), order({ status: 'on-hold' }), { id: 17 }]) expect(send(id, o)).toBe(200);
		expect(state().bookings).toHaveLength(0);
	});
	test('counting can wait until an order is completed', () => {
		const id = shop({ countFrom: 'completed' });
		send(id, order());
		expect(state().bookings).toHaveLength(0);
		send(id, order({ status: 'completed' }));
		expect(state().bookings).toHaveLength(1);
	});
	test('a refund lowers the income on its own day, once', () => {
		const id = shop();
		const refunded = order({ status: 'refunded', refunds: [{ id: 20, total: '-49.00' }] });
		send(id, order());
		send(id, refunded);
		send(id, { ...refunded, date_modified_gmt: '2027-02-01T10:00:00' });
		expect(state().bookings.map((b) => [b.title, b.date, b.amount])).toEqual([['Erstattung 17', '2027-01-08', -4900], ['Bestellung 17', '2027-01-01', 4900]]);
		expect(report(state(), 2027).income).toBe(0);
	});
	test('a refund knows its order, also one from before that was kept', () => {
		const id = shop();
		send(id, order());
		const refunded = order({ status: 'refunded', refunds: [{ id: 20, total: '-49.00' }] });
		send(id, refunded);
		const orderIds = () => state().bookings.map((b) => [b.externalId, b.orderId]);
		expect(orderIds()).toEqual([['refund:20', 17], ['order:17', null]]);
		db.update(booking).set({ orderId: null }).run();
		send(id, refunded);
		expect(orderIds()).toEqual([['refund:20', 17], ['order:17', null]]);
	});
	test('a refund goes to the category the order was moved to', () => {
		const id = shop();
		send(id, order());
		save(db, 'u', 'category', 'abroad', { name: 'Ausland', area: 'income', target: '119', share: 100, tag: '' });
		save(db, 'u', 'booking', state().bookings[0].id, data({ title: 'Bestellung 17', date: '2027-01-01', amount: 4900, categoryId: 'abroad' }));
		send(id, order({ status: 'refunded', refunds: [{ id: 20, total: '-9.00' }] }));
		expect(state().bookings.map((b) => [b.amount, b.categoryId])).toEqual([[-900, 'abroad'], [4900, 'abroad']]);
		expect(report(state(), 2027).fields.get('119')?.amount).toBe(4000);
	});
	test('refunds can be ignored', () => {
		const id = shop({ refunds: false });
		send(id, order());
		send(id, order({ status: 'refunded', refunds: [{ id: 20, total: '-49.00' }] }));
		expect(state().bookings).toHaveLength(1);
	});
	test('another currency waits for the amount', () => {
		send(shop(), order({ currency: 'USD' }));
		expect(state().bookings[0]).toMatchObject({ amount: null, note: '49.00 USD' });
	});
	test('a removed shop stops, but its bookings keep its name', () => {
		const id = shop();
		send(id, order());
		removeConnection(db, 'other', id);
		expect(send(id, order({ id: 18 }))).toBe(200);
		removeConnection(db, 'u', id);
		expect(send(id, order({ id: 19 }))).toBe(404);
		expect(state().bookings).toHaveLength(2);
		expect(state().connections[0]).toMatchObject({ name: 'Plugin-Shop', removed: true, secret: '' });
	});
	test('nobody can take over the connection of someone else', () => {
		const id = shop();
		expect(() => saveConnection(db, 'other', id, { type: 'woocommerce', name: 'X', url: 'https://x.example.com', secret: SECRET, config: { categoryId: categoryId('Verkäufe', 'other'), countFrom: 'completed', refunds: true } })).toThrow(refused('taken'));
	});
});

describe('past orders', () => {
	let server: Server;
	let address = '';
	let orders: ReturnType<typeof order>[] = [];
	let refunds: Record<string, { id: number; date_created_gmt: string }[]> = {};
	let asked: URL[] = [];
	let during: (() => void) | undefined;
	beforeAll(async () => {
		server = createServer((req, res) => {
			const url = new URL(req.url!, 'http://localhost');
			asked.push(url);
			const json = (body: unknown, status = 200, headers = {}) => res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(body));
			if (req.headers.authorization !== `Basic ${Buffer.from('ck_1:cs_1').toString('base64')}`) return json({}, 401);
			during?.();
			const refunded = /^\/wp-json\/wc\/v3\/orders\/(\d+)\/refunds$/.exec(url.pathname)?.[1];
			if (refunded) return json(refunds[refunded] ?? []);
			if (url.pathname !== '/wp-json/wc/v3/orders') return json({}, 404);
			const page = Number(url.searchParams.get('page'));
			const size = Number(url.searchParams.get('per_page'));
			json(orders.slice((page - 1) * size, page * size), 200, { 'x-wp-totalpages': Math.ceil(orders.length / size) });
		}).listen(0);
		await new Promise((r) => server.once('listening', r));
		address = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
	});
	afterAll(() => server.close());
	beforeEach(() => {
		orders = [];
		refunds = {};
		asked = [];
		during = undefined;
	});
	const connect = (config: Partial<ShopConfig> = {}, url = address) => {
		const id = 'a'.repeat(16);
		saveConnection(db, 'u', id, { type: 'woocommerce', name: 'Plugin-Shop', url, secret: SECRET, config: { categoryId: categoryId('Verkäufe'), countFrom: 'processing', refunds: true, ...config } });
		return id;
	};
	const load = (id: string, more = {}, who = 'u') => importOrders(db, who, id, { key: 'ck_1', secret: 'cs_1', from: '2026-01-01', page: 1, ...more });
	const booked = () => state().bookings.map((b) => [b.title, b.date, b.amount]);

	test('count from the day they were paid, and never twice', async () => {
		const id = connect();
		orders = [
			order({ id: 1, number: '1', date_paid_gmt: '2025-12-31T22:59:00' }),
			// Already the new year where the person is
			order({ id: 2, number: '2', date_paid_gmt: '2025-12-31T23:30:00' }),
			order({ id: 3, number: '3', status: 'completed', date_paid_gmt: '2026-05-01T10:00:00' }),
			order({ id: 4, number: '4', status: 'cancelled' }),
			order({ id: 5, number: '5', status: 'pending', date_paid_gmt: null })
		];
		send(id, orders[2]);
		expect(await load(id)).toEqual({ added: 1, checked: 5, pages: 1 });
		expect(booked()).toEqual([['Bestellung 3', '2026-05-01', 4900], ['Bestellung 2', '2026-01-01', 4900]]);
		expect(await load(id)).toMatchObject({ added: 0 });
		send(id, orders[1]);
		expect(state().bookings).toHaveLength(2);
		expect(asked[0].searchParams.get('modified_after')).toBe('2025-12-30T00:00:00');
	});
	test('refunds count on their real day, also those for orders from before', async () => {
		const id = connect();
		orders = [
			order({ id: 1, number: '1', status: 'refunded', date_paid_gmt: '2025-11-01T10:00:00', date_modified_gmt: '2026-09-09T10:00:00', refunds: [{ id: 11, total: '-49.00' }] }),
			order({ id: 2, number: '2', date_paid_gmt: '2026-02-01T10:00:00', date_modified_gmt: '2026-09-09T10:00:00', refunds: [{ id: 12, total: '-9.00' }] }),
			order({ id: 3, number: '3', date_paid_gmt: '2025-02-01T10:00:00', date_modified_gmt: '2026-09-09T10:00:00', refunds: [{ id: 13, total: '-9.00' }] }),
			order({ id: 4, number: '4', status: 'cancelled', refunds: [{ id: 14, total: '-9.00' }] })
		];
		refunds = { 1: [{ id: 11, date_created_gmt: '2026-01-15T10:00:00' }], 2: [{ id: 12, date_created_gmt: '2026-03-01T10:00:00' }], 3: [{ id: 13, date_created_gmt: '2025-03-01T10:00:00' }] };
		expect(await load(id)).toMatchObject({ added: 3 });
		expect(booked()).toEqual([['Erstattung 2', '2026-03-01', -900], ['Bestellung 2', '2026-02-01', 4900], ['Erstattung 1', '2026-01-15', -4900]]);
		expect(report(state(), 2026).income).toBe(-900);
	});
	test('refunds can be ignored here too', async () => {
		const id = connect({ refunds: false });
		orders = [order({ refunds: [{ id: 20, total: '-9.00' }] })];
		expect(await load(id)).toMatchObject({ added: 1 });
		expect(asked).toHaveLength(1);
	});
	test('come page by page', async () => {
		const id = connect();
		orders = Array.from({ length: 51 }, (_, i) => order({ id: i + 1 }));
		expect(await load(id)).toEqual({ added: 50, checked: 50, pages: 2 });
		expect(await load(id, { page: 2 })).toEqual({ added: 1, checked: 1, pages: 2 });
	});
	test('problems say what they are, and the webhook is not to blame', async () => {
		const id = connect();
		await expect(load(id, { secret: 'wrong' })).rejects.toEqual(refused('denied'));
		await expect(load(id, { from: '2026-02-30' })).rejects.toEqual(refused('invalid'));
		await expect(load(id, {}, 'other')).rejects.toEqual(refused('missing'));
		expect(state().connections[0]).toMatchObject({ problem: null, lastAt: null });
		connect({}, `${address}/blog`);
		await expect(load(id)).rejects.toEqual(refused('unexpected'));
		connect({}, 'http://127.0.0.1:1');
		await expect(load(id)).rejects.toEqual(refused('unreachable'));
		connect({}, 'http://shop.example.com');
		await expect(load(id)).rejects.toEqual(refused('https'));
	});
	test('a shop that is removed in the meantime gets nothing', async () => {
		const id = connect();
		orders = [order()];
		during = () => removeConnection(db, 'u', id);
		await expect(load(id)).rejects.toEqual(refused('missing'));
		expect(state().bookings).toHaveLength(0);
	});
});

describe('Paperless-ngx', () => {
	let server: Server;
	let address = '';
	let token = 'token';
	const documents: Record<string, Record<string, unknown>> = {};
	const named: Record<string, string> = { 'tags/1': 'Bewirtung', 'tags/2': 'Eingang', 'document_types/5': 'Software' };
	beforeAll(async () => {
		server = createServer((req, res) => {
			const path = req.url!.replace(/^\/api\//, '').replace(/\/(\?.*)?$/, '');
			const json = (body: unknown, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
			if (req.headers.authorization !== `Token ${token}`) return json({}, 401);
			if (path === 'custom_fields') return json({ results: [{ id: 1, name: 'Betrag', data_type: 'monetary' }, { id: 2, name: 'Bezahlt am', data_type: 'date' }, { id: 3, name: 'Link', data_type: 'url' }, { id: 4, name: 'Kategorie', data_type: 'select', extra_data: { select_options: [null, { id: 'o1', label: 'Hosting und Software' }, { id: 'o2', label: ' BEWIRTUNG' }, { id: 'o3', label: 'Unbekannt' }] } }, { id: 5, name: 'Konto', data_type: 'string', extra_data: null }] });
			if (named[path]) return json({ id: 1, name: named[path] });
			const doc = documents[path];
			return doc ? json(doc) : json({}, 404);
		}).listen(0);
		await new Promise((r) => server.once('listening', r));
		address = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
	});
	afterAll(() => server.close());
	beforeEach(() => {
		token = 'token';
		documents['documents/7'] = { id: 7, title: 'Restaurant', created: '2026-12-18', tags: [1, 2], document_type: 5, custom_fields: [{ field: 1, value: 'EUR85.00' }, { field: 2, value: '2026-12-20' }] };
	});
	const id = 'd'.repeat(16);
	const connect = (config: Partial<PaperlessConfig> = {}, more = {}) => saveConnection(db, 'u', id, { type: 'paperless', name: 'Firma', url: address, token: 'token', secret: SECRET, config: { amountField: 'Betrag', dateField: '', categoryBy: 'tag', direct: true, ...config }, ...more });
	const report7 = () => receiveDocument(db, id, '{"doc_id":"7"}', SECRET);

	test('a document becomes a booking with amount and category', async () => {
		connect();
		expect(await report7()).toBe(200);
		expect(state().bookings).toEqual([expect.objectContaining({ title: 'Restaurant', amount: 8500, date: '2026-12-18', categoryId: categoryId('Bewirtung'), externalId: 'document:7', review: false })]);
		expect(report(state(), 2026).expense).toBe(5950);
	});
	test('by type, and with the day of the payment', async () => {
		connect({ categoryBy: 'type', dateField: 'Bezahlt am' });
		await report7();
		expect(state().bookings[0]).toMatchObject({ date: '2026-12-20', categoryId: categoryId('Hosting und Software') });
	});
	test.each([
		['Kategorie', 'o1', 'Hosting und Software'],
		['Kategorie', 'o2', 'Bewirtung'],
		['Kategorie', 'o3', null],
		['Kategorie', 'gone', null],
		['Kategorie', null, null],
		['Konto', 'software', 'Hosting und Software'],
		['Konto', 'hosting und software', 'Hosting und Software'],
		['Konto', '', null],
		['Renamed since', 'o1', null]
	])('by the custom field %s with %s', async (categoryField, value, expected) => {
		connect({ categoryBy: 'field', categoryField });
		// The tag would lead to another category, but it isn't asked
		documents['documents/7'] = { ...documents['documents/7'], custom_fields: [{ field: 1, value: 'EUR85.00' }, { field: categoryField === 'Konto' ? 5 : 4, value }] };
		expect(await report7()).toBe(200);
		expect(state().bookings[0]).toMatchObject({ amount: 8500, categoryId: expected && categoryId(expected) });
	});
	test('a tag that is only the name of a category means something else', async () => {
		connect();
		save(db, 'u', 'category', 'inbox', { name: 'Eingang', area: 'expense', target: '183', share: 100, tag: '' });
		documents['documents/7'] = { ...documents['documents/7'], tags: [2] };
		await report7();
		expect(state().bookings[0].categoryId).toBeNull();
	});
	test('a field has to be named to go by it', () => {
		expect(() => connect({ categoryBy: 'field' })).toThrow(refused('invalid'));
	});
	test('what is missing is filled in later, but never over what a person entered', async () => {
		connect();
		documents['documents/7'] = { ...documents['documents/7'], custom_fields: [], tags: [] };
		await report7();
		expect(state().bookings[0]).toMatchObject({ amount: null, categoryId: null });
		documents['documents/7'] = { ...documents['documents/7'], custom_fields: [{ field: 1, value: 'EUR12.80' }], tags: [1] };
		await Promise.all([report7(), report7()]);
		expect(state().bookings).toHaveLength(1);
		expect(state().bookings[0]).toMatchObject({ amount: 1280, categoryId: categoryId('Bewirtung') });
		documents['documents/7'] = { ...documents['documents/7'], custom_fields: [{ field: 1, value: 'EUR99.00' }] };
		await report7();
		expect(state().bookings[0].amount).toBe(1280);
	});
	test('without direct booking it waits for a look, but keeps what is known', async () => {
		connect({ direct: false });
		await report7();
		expect(state().bookings[0]).toMatchObject({ review: true, amount: 8500, categoryId: categoryId('Bewirtung') });
		expect(report(state(), 2026).expense).toBe(0);
		save(db, 'u', 'booking', state().bookings[0].id, data());
		expect(report(state(), 2026).expense).toBe(5950);
	});
	test('a deleted receipt starts over when the document changes', async () => {
		connect();
		await report7();
		save(db, 'u', 'booking', state().bookings[0].id, data({ title: 'Renamed', amount: 1, note: 'Old', share: 50 }));
		remove(db, 'u', 'booking', state().bookings[0].id);
		documents['documents/7'] = { ...documents['documents/7'], custom_fields: [{ field: 1, value: 'EUR90.00' }] };
		await report7();
		await report7();
		expect(state().bookings).toEqual([expect.objectContaining({ title: 'Restaurant', amount: 9000, note: '', share: null, categoryId: categoryId('Bewirtung'), externalId: 'document:7' })]);
	});
	test.each([['with its document', true], ['from before the document was kept', false]])('a purchase does not come back as a receipt, %s', async (_, linked) => {
		connect();
		await report7();
		const { id: bookingId, title, date } = state().bookings[0];
		save(db, 'u', 'asset', 'a1', { date, title, cost: 8500, share: 100, years: 3, group: 'office', note: '', disposed: null, ...(linked && { bookingId }) });
		remove(db, 'u', 'booking', bookingId);
		await report7();
		expect(state().bookings).toHaveLength(0);
		// Without the purchase, there is nothing it could double
		remove(db, 'u', 'asset', 'a1');
		await report7();
		expect(state().bookings).toHaveLength(1);
	});
	test('a receipt that becomes a purchase keeps its document', async () => {
		connect();
		await report7();
		const receipt = state().bookings[0].id;
		const purchase = { date: '2026-12-18', title: 'Laptop', cost: 8500, share: 100, years: 3, group: 'office', note: '', disposed: null };
		save(db, 'other', 'asset', 'a0', { ...purchase, bookingId: receipt });
		expect(state('other').assets[0]).toMatchObject({ source: '', externalId: null });
		save(db, 'u', 'asset', 'a1', { ...purchase, bookingId: receipt });
		// Changing it later doesn't mention the receipt anymore
		save(db, 'u', 'asset', 'a1', { ...purchase, years: 5 });
		expect(state().assets[0]).toMatchObject({ years: 5, source: id, externalId: 'document:7' });
		remove(db, 'u', 'asset', 'a1');
		save(db, 'u', 'asset', 'a2', { ...purchase, bookingId: receipt });
		expect(state().assets).toEqual([expect.objectContaining({ id: 'a2', externalId: 'document:7' })]);
		save(db, 'u', 'booking', 'typed', data());
		save(db, 'u', 'asset', 'a3', { ...purchase, bookingId: 'typed' });
		expect(state().assets.find((a) => a.id === 'a3')).toMatchObject({ source: '', externalId: null });
	});
	test('another currency is not taken for euros', async () => {
		connect();
		documents['documents/7'] = { ...documents['documents/7'], custom_fields: [{ field: 1, value: 'USD85.00' }] };
		await report7();
		expect(state().bookings[0].amount).toBeNull();
	});
	test('problems are kept until it works again', async () => {
		connect();
		token = 'changed';
		expect(await report7()).toBe(502);
		expect(state().connections[0].problem).toBe('denied');
		token = 'token';
		expect(await report7()).toBe(200);
		expect(state().connections[0].problem).toBeNull();
		expect(await receiveDocument(db, id, '{"doc_id":"7"}', 'wrong')).toBe(401);
		expect(await receiveDocument(db, id, 'nothing', SECRET)).toBe(400);
	});
	test('the token never leaves the server, and not for another address', async () => {
		connect();
		expect(JSON.stringify(state())).not.toContain('"token"');
		connect({}, { token: '' });
		expect(await report7()).toBe(200);
		expect(() => connect({}, { token: '', url: 'https://evil.example.com' })).toThrow(refused('token'));
		await expect(paperlessFields(db, 'u', { url: 'https://evil.example.com', token: '', id })).rejects.toEqual(refused('token'));
		await expect(paperlessFields(db, 'other', { url: address, token: '', id })).rejects.toEqual(refused('token'));
	});
	test('offers the fields that fit', async () => {
		expect(await paperlessFields(db, 'u', { url: address, token: 'token' })).toEqual({ amount: ['Betrag', 'Konto'], date: ['Bezahlt am'], category: ['Kategorie', 'Konto'] });
		await expect(paperlessFields(db, 'u', { url: address, token: 'nope' })).rejects.toEqual(refused('denied'));
		await expect(paperlessFields(db, 'u', { url: 'http://127.0.0.1:1', token: 'x' })).rejects.toEqual(refused('unreachable'));
	});
	test.each([['{"doc_id": 7}', 7], ['doc_id=7', 7], ['doc_url=https%3A%2F%2Fp.example.com%2Fdocuments%2F42%2F', 42], ['{"url":"https://p.example.com/documents/42/"}', 42], ['12', 12], ['{"owner_id":3}', null], ['100%', null]])('finds the document in %s', (body, expected) => expect(documentId(body)).toBe(expected));
});
