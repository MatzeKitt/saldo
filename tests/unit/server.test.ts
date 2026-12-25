import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { report } from '../../src/lib/domain/report.ts';
import type { PaperlessConfig, ShopConfig, State } from '../../src/lib/domain/types.ts';
import { documentId, paperlessFields, receiveDocument, receiveOrder, removeConnection, saveConnection } from '../../src/lib/server/connections.ts';
import { openDatabase, type Db } from '../../src/lib/server/db/open.ts';
import { user } from '../../src/lib/server/db/schema.ts';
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
			if (path === 'custom_fields') return json({ results: [{ id: 1, name: 'Betrag', data_type: 'monetary' }, { id: 2, name: 'Bezahlt am', data_type: 'date' }, { id: 3, name: 'Link', data_type: 'url' }] });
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
		expect(await paperlessFields(db, 'u', { url: address, token: 'token' })).toEqual({ amount: ['Betrag'], date: ['Bezahlt am'] });
		await expect(paperlessFields(db, 'u', { url: address, token: 'nope' })).rejects.toEqual(refused('denied'));
		await expect(paperlessFields(db, 'u', { url: 'http://127.0.0.1:1', token: 'x' })).rejects.toEqual(refused('unreachable'));
	});
	test.each([['{"doc_id": 7}', 7], ['doc_id=7', 7], ['doc_url=https%3A%2F%2Fp.example.com%2Fdocuments%2F42%2F', 42], ['{"url":"https://p.example.com/documents/42/"}', 42], ['12', 12], ['{"owner_id":3}', null], ['100%', null]])('finds the document in %s', (body, expected) => expect(documentId(body)).toBe(expected));
});
