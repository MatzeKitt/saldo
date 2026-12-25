// Saldo with sample data, for trying it out. Everyone is signed in without a password, so it only listens on this machine
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';

const PORT = 3100;
const MOCK_PORT = 9300;
const URL_ = `http://localhost:${PORT}`;
const SECRET = 'demo'.repeat(12);

const start = (file, env) => {
	const child = spawn(process.execPath, [file], { stdio: 'inherit', env: { ...process.env, ...env } });
	child.on('exit', (code) => stop(code ?? 0));
	return child;
};
const children = [];
let stopping = false;
function stop(code = 0) {
	if (stopping) return;
	stopping = true;
	for (const child of children) child.kill();
	process.exitCode = code;
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

children.push(start('tests/e2e/mock-servers.mjs', { MOCK_PORT: String(MOCK_PORT), MOCK_USER: 'demo' }));
children.push(
	start('build', { HOST: '127.0.0.1', PORT: String(PORT), ORIGIN: URL_, OIDC_ISSUER: `http://localhost:${MOCK_PORT}`, OIDC_CLIENT_ID: 'saldo', OIDC_CLIENT_SECRET: 'secret', OIDC_NAME: 'Demo', DATA_DIR: 'data/demo' })
);

async function ready(url) {
	for (let i = 0; i < 50 && !stopping; i++) {
		if (await fetch(url).then((r) => r.ok, () => false)) return;
		await new Promise((r) => setTimeout(r, 200));
	}
	throw new Error(`${url} did not start`);
}

/** Goes through the sign-in like a browser and returns the cookie. */
async function signIn() {
	const cookie = (r) => r.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; ');
	const login = await fetch(`${URL_}/auth/login`, { redirect: 'manual' });
	const provider = await fetch(login.headers.get('location'), { redirect: 'manual' });
	return cookie(await fetch(provider.headers.get('location'), { redirect: 'manual', headers: { cookie: cookie(login) } }));
}

async function seed() {
	const cookie = await signIn();
	const api = async (method, path, data, headers = {}) => {
		const body = data === undefined || typeof data === 'string' ? data : JSON.stringify(data);
		const response = await fetch(URL_ + path, { method, body, headers: { cookie, origin: URL_, 'content-type': 'application/json', ...headers } });
		if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
		return response.status === 200 && response.headers.get('content-type')?.includes('json') ? response.json() : null;
	};
	const state = await api('GET', '/api/state');
	if (state.bookings.length || state.assets.length || state.connections.length) return false;

	const category = (name) => state.categories.find((c) => c.name === name).id;
	const now = new Date();
	const pad = (n) => String(n).padStart(2, '0');
	const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	const year = now.getFullYear();
	let id = 0;
	const book = (date, title, euros, name, more = {}) =>
		date <= today && api('PUT', `/api/records/booking/demo${++id}`, { date, title, amount: Math.round(euros * 100), categoryId: category(name), note: '', occasion: '', guests: '', recurringId: null, ...more });

	const shops = [['Plugin-Shop', 'de0000000001', 4100], ['Theme-Shop', 'de0000000002', 1180]];
	for (const [name, key] of shops)
		await api('PUT', `/api/connections/${key}`, { type: 'woocommerce', name, url: `https://${name.toLowerCase()}.example.com`, secret: SECRET, config: { categoryId: category('Verkäufe'), countFrom: 'processing', refunds: true } });
	await api('PUT', '/api/connections/de0000000003', { type: 'paperless', name: 'Paperless Firma', url: `http://localhost:${MOCK_PORT + 1}`, token: 'paperless-token', secret: SECRET, config: { amountField: 'Betrag', dateField: '', categoryBy: 'tag', direct: true } });

	// This year and the one before, always up to today
	const prices = [49, 89, 49, 149, 49, 89, 49];
	for (const y of [year - 1, year]) {
		for (let month = 1; month <= 12; month++) {
			for (const [s, [, key, first]] of shops.entries()) {
				for (let n = 0; n < 3 + ((month + s + y) % 3); n++) {
					const date = `${y}-${pad(month)}-${pad(2 + ((n * 7 + month * 3 + s * 2) % 26))}`;
					if (date > today) continue;
					const number = first + (y - year + 1) * 200 + month * 12 + n;
					const order = JSON.stringify({ id: number, number: String(number), status: 'completed', currency: 'EUR', total: prices[(n + month + s) % prices.length].toFixed(2), date_paid_gmt: `${date}T10:00:00`, refunds: [] });
					await api('POST', `/api/hooks/woocommerce/${key}`, order, { 'x-wc-webhook-signature': createHmac('sha256', SECRET).update(order).digest('base64') });
				}
			}
			if (month % 2) await book(`${y}-${pad(month)}-18`, `Rechnung ${y}-${pad((month + 1) / 2)}`, 700 + ((month * 370 + y) % 1500), 'Aufträge');
		}
		await book(`${y}-02-24`, 'Druckerpapier und Toner', 86.35, 'Bürobedarf');
		await book(`${y}-03-19`, 'Restaurant, Projektstart', 72.4, 'Bewirtung', { occasion: 'Projektstart', guests: 'Alex Beispiel, Kim Muster' });
		await book(`${y}-04-14`, 'Konferenzticket', 249, 'Fortbildung');
		await book(`${y}-05-19`, 'Übersetzung ins Französische', 640, 'Fremdleistungen');
		await book(`${y}-06-04`, 'Bahnfahrt zur Konferenz', 118.6, 'Fahrtkosten');
		await book(`${y}-06-05`, 'Hotel, zwei Nächte', 238, 'Übernachtungen');
		await book(`${y}-06-30`, 'Steuerberatung', 476, 'Steuerberatung');
		await book(`${y}-08-14`, 'Dachdecker, Arbeitskosten', 412.5, 'Handwerker und Haushalt');
		await book(`${y}-09-25`, 'Café, Projektabschluss', 38.6, 'Bewirtung', { occasion: 'Projektabschluss' });
		await book(`${y}-12-06`, 'Spende', 100, 'Spenden');
	}

	const assets = [['Bürostuhl', year - 3, '10-05', 1049, 13, 'office'], ['Schreibtisch', year - 2, '03-14', 1149, 13, 'office'], ['Kamera', year - 1, '06-20', 1680, 7, 'other'], ['Smartphone', year - 1, '11-11', 999, 5, 'office'], ['Notebook', year - 1, '02-10', 2349, 1, 'office'], ['Monitor', year, '01-07', 549, 1, 'office']];
	for (const [i, [title, y, day, euros, years, group]] of assets.entries())
		if (`${y}-${day}` <= today) await api('PUT', `/api/records/asset/demo${i}`, { title, date: `${y}-${day}`, cost: euros * 100, years, group, note: '', disposed: null });

	const recurring = [['Coworking-Platz', 129, 'Miete und Coworking', 'monthly', '01-01'], ['Server-Hosting', 38.9, 'Hosting und Software', 'monthly', '01-01'], ['Internet und Telefon', 44.95, 'Internet und Telefon', 'monthly', '01-03'], ['Domains', 71.4, 'Hosting und Software', 'yearly', '01-10'], ['Support-Vertrag', 390, 'Aufträge', 'quarterly', '02-05'], ['Berufsunfähigkeitsversicherung', 46.8, 'Versicherungen (privat)', 'monthly', '01-01']];
	for (const [i, [title, euros, name, interval, day]] of recurring.entries()) {
		const first = `${year - 1}-${day}`;
		await api('PUT', `/api/records/recurring/demo${i}`, { title, amount: Math.round(euros * 100), categoryId: category(name), interval, anchor: first, next: first, note: '' });
	}
	// One receipt that is complete, and one that still needs a look
	for (const document of [7, 8]) await api('POST', '/api/hooks/paperless/de0000000003', { doc_id: document }, { 'x-saldo-token': SECRET });
	return true;
}

try {
	await Promise.all([ready(`${URL_}/sign-in`), ready(`http://localhost:${MOCK_PORT}/jwks`)]);
	const fresh = await seed();
	console.log(`\nSaldo is running on ${URL_}${fresh ? ' with fresh sample data' : ''}. Stop it with Ctrl+C.\n`);
} catch (error) {
	console.error(error);
	stop(1);
}
