import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { createHmac } from 'node:crypto';

const now = new Date();
const year = now.getFullYear();
const pad = (n: number) => String(n).padStart(2, '0');
const today = `${year}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

async function signIn(context: BrowserContext, user = `user-${crypto.randomUUID()}`): Promise<Page> {
	await context.addCookies([{ name: 'mock_user', value: user, url: 'http://localhost:9200' }]);
	const page = await context.newPage();
	await page.goto('/');
	await page.getByRole('link', { name: 'Mit Mock ID anmelden' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	await expect(page).toHaveURL('/');
	return page;
}

const panel = (page: Page) => page.getByRole('dialog');
const add = (page: Page) => page.getByRole('button', { name: 'Buchung hinzufügen' }).filter({ visible: true }).first().click();
/** A panel closes by going back in the history, which ends a moment after it is out of sight. */
async function closed(page: Page) {
	await expect(panel(page)).toBeHidden();
	await expect.poll(() => page.evaluate(() => JSON.stringify(history.state))).not.toContain('"panel"');
}
async function save(page: Page, name = 'Speichern') {
	await panel(page).getByRole('button', { name, exact: true }).click();
	await closed(page);
}
async function book(page: Page, title: string, amount: string, category: string, type = 'Ausgabe') {
	await add(page);
	await panel(page).getByRole('button', { name: type, exact: true }).click();
	await panel(page).getByLabel(type === 'Einnahme' ? 'Woher kam das Geld?' : 'Wofür war das?').fill(title);
	await panel(page).getByLabel('Betrag').fill(amount);
	await panel(page).getByLabel('Kategorie').selectOption({ label: category });
	await save(page);
}
/** The row of a booking, in the table as well as in the list on the phone. */
const row = (page: Page, title: string) => page.getByRole('button', { name: title }).filter({ visible: true }).first();

test('sign in, income, and a meal that counts with 70 percent', async ({ context }) => {
	const page = await signIn(context);
	await expect(page.getByRole('heading', { name: 'Willkommen bei Saldo' })).toBeVisible();
	await book(page, 'Rechnung 1', '1.000,00', 'Aufträge', 'Einnahme');
	await add(page);
	await panel(page).getByLabel('Wofür war das?').fill('Restaurant');
	await panel(page).getByLabel('Betrag').fill('85');
	await panel(page).getByLabel('Kategorie').selectOption({ label: 'Bewirtung' });
	await expect(panel(page).getByText('59,50 €')).toBeVisible();
	await expect(panel(page).getByText('25,50 €')).toBeVisible();
	await panel(page).getByLabel('Anlass').fill('Projektstart');
	await save(page);
	await expect(page.getByText('940,50 €').first()).toBeVisible();
	await page.goto('/tax');
	await expect(page.getByRole('row', { name: /Bewirtungsaufwendungen, abziehbar/ })).toContainText('59,50 €');
	await expect(page.getByRole('row', { name: /Bewirtungsaufwendungen, nicht abziehbar/ })).toContainText('25,50 €');
	await expect(page.getByRole('row', { name: /Steuerpflichtiger Gewinn/ })).toContainText('940,50 €');
});

test('a form explains what is missing', async ({ context }) => {
	const page = await signIn(context);
	await add(page);
	await panel(page).getByRole('button', { name: 'Speichern' }).click();
	await expect(panel(page).getByText('Gib eine kurze Bezeichnung ein.')).toBeVisible();
	await expect(panel(page).getByText('Wähle eine Kategorie.')).toBeVisible();
	await expect(panel(page).getByLabel('Wofür war das?')).toBeFocused();
	// The back button closes the panel instead of leaving the page
	await page.goBack();
	await expect(panel(page)).toBeHidden();
	await expect(page).toHaveURL('/');
});

test('deleting can be undone', async ({ context }) => {
	const page = await signIn(context);
	await book(page, 'Porto', '21,60', 'Bürobedarf');
	await row(page, 'Porto').click();
	await panel(page).getByRole('button', { name: 'Löschen' }).click();
	await closed(page);
	await expect(row(page, 'Porto')).toBeHidden();
	await page.getByRole('button', { name: 'Rückgängig' }).click();
	await expect(row(page, 'Porto')).toBeVisible();
});

test('a booking can be duplicated', async ({ context }) => {
	const page = await signIn(context);
	await add(page);
	await panel(page).getByLabel('Wofür war das?').fill('Restaurant');
	await panel(page).getByLabel('Bezahlt am').fill(`${year}-01-01`);
	await panel(page).getByLabel('Betrag').fill('85');
	await panel(page).getByLabel('Kategorie').selectOption({ label: 'Bewirtung' });
	await panel(page).getByLabel('Anlass').fill('Projektstart');
	await save(page);
	await row(page, 'Restaurant').click();
	await panel(page).getByRole('button', { name: 'Duplizieren' }).click();
	await expect(panel(page).getByRole('heading', { name: 'Neue Buchung' })).toBeVisible();
	await expect(panel(page).getByLabel('Wofür war das?')).toBeFocused();
	await expect(panel(page).getByLabel('Bezahlt am')).toHaveValue(`${year}-01-01`);
	await expect(panel(page).getByLabel('Anlass')).toHaveValue('Projektstart');
	// Nothing is there before it is saved
	await page.goBack();
	await closed(page);
	const bookings = async () => (await (await page.request.get('/api/state')).json()).bookings as { title: string; date: string; amount: number; occasion: string }[];
	expect(await bookings()).toHaveLength(1);
	await row(page, 'Restaurant').click();
	await panel(page).getByRole('button', { name: 'Duplizieren' }).click();
	await panel(page).getByLabel('Wofür war das?').fill('Café');
	await panel(page).getByLabel('Betrag').fill('20');
	await save(page);
	expect((await bookings()).map((b) => [b.title, b.date, b.amount, b.occasion])).toEqual([['Café', `${year}-01-01`, 2000, 'Projektstart'], ['Restaurant', `${year}-01-01`, 8500, 'Projektstart']]);
});

test('a purchase can be duplicated, without the day it was sold', async ({ context }) => {
	const page = await signIn(context);
	await page.request.put('/api/records/asset/camera', { headers: { origin: new URL(page.url()).origin }, data: { title: 'Kamera', date: `${year - 1}-07-15`, cost: 168_000, share: 70, years: 7, group: 'other', note: '', disposed: `${year}-01-01` } });
	await page.goto('/depreciation');
	await row(page, 'Kamera').click();
	await panel(page).getByRole('button', { name: 'Duplizieren' }).click();
	await expect(panel(page).getByLabel('Was hast du angeschafft?')).toHaveValue('Kamera');
	await save(page);
	const { assets } = await (await page.request.get('/api/state')).json();
	expect(assets).toHaveLength(2);
	expect(assets.find((a: { id: string }) => a.id !== 'camera')).toMatchObject({ title: 'Kamera', date: `${year - 1}-07-15`, cost: 168_000, share: 70, years: 7, group: 'other', disposed: null });
	expect(assets.find((a: { id: string }) => a.id === 'camera')).toMatchObject({ date: `${year - 1}-07-15`, disposed: `${year}-01-01` });
});

test('a purchase is spread over all its years', async ({ context }) => {
	const page = await signIn(context);
	await page.goto('/depreciation');
	await page.getByRole('button', { name: 'Anschaffung hinzufügen' }).click();
	await panel(page).getByLabel('Was hast du angeschafft?').fill('Kamera');
	await panel(page).getByLabel('Gekauft am').fill(`${year - 1}-07-15`);
	await panel(page).getByLabel('Betrag').fill('1.680,00');
	await panel(page).getByRole('button', { name: 'Kamera 7' }).click();
	await panel(page).getByLabel('Gruppe in der Anlage AVEÜR').selectOption({ label: 'Andere' });
	await expect(panel(page).getByRole('listitem')).toHaveCount(8);
	await expect(panel(page).getByText(`Ende ${year + 6}`)).toBeVisible();
	await save(page);
	await expect(page.getByText(`Gespeichert im Jahr ${year - 1}`)).toBeVisible();
	await expect(page.locator('.big')).toHaveText('240,00 €');
	await page.goto('/tax?form=assets');
	await expect(page.getByRole('row', { name: /Buchwerte zu Beginn/ })).toContainText('1.560,00 €');
	await expect(page.getByRole('row', { name: /Buchwerte am Ende/ })).toContainText('1.320,00 €');
	// In the year of the purchase, only six months count
	await page.goto('/statistics');
	await page.getByRole('button', { name: 'Vorheriges Jahr' }).click();
	await page.goto('/tax');
	await expect(page.getByRole('heading', { name: `Steuererklärung ${year - 1}` })).toBeVisible();
	await expect(page.getByRole('row', { name: /AfA auf bewegliche/ })).toContainText('120,00 €');
});

test('a recurring payment catches up and can be stopped', async ({ context }) => {
	const page = await signIn(context);
	await page.goto('/recurring');
	await page.getByRole('button', { name: 'Zahlung hinzufügen' }).click();
	await panel(page).getByLabel('Wofür war das?').fill('Hosting');
	await panel(page).getByLabel('Bezahlt am').fill(`${year}-01-01`);
	await panel(page).getByLabel('Betrag').fill('10');
	await panel(page).getByLabel('Kategorie').selectOption({ label: 'Hosting und Software' });
	await expect(panel(page).getByRole('button', { name: 'Monatlich' })).toHaveAttribute('aria-pressed', 'true');
	await save(page);
	await expect(page.getByText('120,00 € pro Jahr')).toBeVisible();
	const count = now.getMonth() + 1;
	await page.goto('/bookings');
	await expect(page.getByRole('status').first()).toContainText(`${count} Buchung`);
	await page.goto('/recurring');
	await row(page, 'Hosting').click();
	await panel(page).getByRole('button', { name: 'Beenden' }).click();
	await closed(page);
	await expect(page.getByText('Noch keine.').first()).toBeVisible();
	await page.goto('/bookings');
	await expect(page.getByRole('status').first()).toContainText(`${count} Buchung`);
});

test('own categories with their own share', async ({ context }) => {
	const page = await signIn(context);
	await page.goto('/settings/categories');
	await page.getByRole('button', { name: 'Kategorie hinzufügen' }).click();
	await panel(page).getByLabel('Name').fill('Mobilfunk');
	await panel(page).getByLabel('Landet in').selectOption('280');
	await panel(page).getByRole('button', { name: 'Anderer Anteil' }).click();
	await panel(page).getByLabel('Anteil in Prozent').fill('40');
	await save(page, 'Kategorie speichern');
	await page.goto('/');
	await book(page, 'Handyvertrag', '30', 'Mobilfunk');
	await expect(page.getByText('40 % zählen: 12,00 €')).toBeVisible();
	await page.goto('/settings/categories');
	await row(page, 'Mobilfunk').click();
	await expect(panel(page).getByText('Lässt sich erst löschen')).toBeVisible();
	await expect(panel(page).getByRole('button', { name: 'Löschen' })).toBeHidden();
});

test('a percentage for a single booking, a purchase, and a recurring payment', async ({ context }) => {
	const page = await signIn(context);
	await add(page);
	await panel(page).getByLabel('Wofür war das?').fill('Handyvertrag');
	await panel(page).getByLabel('Betrag').fill('50');
	await panel(page).getByLabel('Kategorie').selectOption({ label: 'Internet und Telefon' });
	await expect(panel(page).getByLabel('Anteil')).toHaveValue('100');
	await panel(page).getByLabel('Anteil').fill('0');
	await panel(page).getByRole('button', { name: 'Speichern' }).click();
	await expect(panel(page).getByText('Gib 1 bis 100 Prozent ein.')).toBeVisible();
	await panel(page).getByLabel('Anteil').fill('40');
	await expect(panel(page).getByText('20,00 €')).toBeVisible();
	await save(page);
	await expect(page.getByText('40 % zählen: 20,00 €')).toBeVisible();
	await row(page, 'Handyvertrag').click();
	await expect(panel(page).getByLabel('Anteil')).toHaveValue('40');
	// The law sets it for meals, and income always counts in full
	await panel(page).getByLabel('Kategorie').selectOption({ label: 'Bewirtung' });
	await expect(panel(page).getByLabel('Anteil')).toBeHidden();
	await expect(panel(page).getByText('35,00 €')).toBeVisible();
	await panel(page).getByRole('button', { name: 'Einnahme', exact: true }).click();
	await expect(panel(page).getByLabel('Anteil')).toBeHidden();
	await page.goBack();
	await closed(page);
	await add(page);
	await panel(page).getByRole('button', { name: 'Anschaffung', exact: true }).click();
	await panel(page).getByLabel('Was hast du angeschafft?').fill('iPad');
	await panel(page).getByLabel('Betrag').fill('1.200');
	await panel(page).getByLabel('Gekauft am').fill(`${year}-01-10`);
	await panel(page).getByLabel('Anteil').fill('70');
	await expect(panel(page).getByText('70 % zählen: 840,00 €')).toBeVisible();
	await save(page);
	await page.goto('/tax');
	await expect(page.getByRole('row', { name: /AfA auf bewegliche/ })).toContainText('280,00 €');
	await expect(page.getByRole('row', { name: /Telekommunikation/ })).toContainText('20,00 €');
});

test('two shops report orders, signed and only once', async ({ context, playwright, baseURL }) => {
	const page = await signIn(context);
	const outside = await playwright.request.newContext();
	const hooks: { url: string; secret: string }[] = [];
	await page.goto('/settings/connections');
	for (const name of ['Plugin-Shop', 'Theme-Shop']) {
		await page.getByRole('button', { name: 'Shop hinzufügen' }).click();
		await panel(page).getByLabel('Name').fill(name);
		await panel(page).getByLabel('Adresse', { exact: true }).fill('https://shop.example.com');
		hooks.push({ url: await panel(page).getByLabel('Auslieferungs-URL', { exact: true }).inputValue(), secret: await panel(page).getByLabel('Geheimer Schlüssel', { exact: true }).inputValue() });
		await save(page, 'Shop speichern');
	}
	expect(hooks[0].url).toContain(`${baseURL}/api/hooks/woocommerce/`);
	expect(hooks[0].url).not.toBe(hooks[1].url);
	// The unsigned test when a webhook is saved, sent as a form without an origin
	expect((await outside.post(hooks[0].url, { form: { webhook_id: '3' } })).status()).toBe(200);
	const order = (total: string) => JSON.stringify({ id: 5, number: '5', status: 'processing', currency: 'EUR', total, date_paid_gmt: `${today}T10:00:00`, refunds: [] });
	const send = (hook: (typeof hooks)[number], body: string, secret = hook.secret) =>
		outside.post(hook.url, { data: body, headers: { 'content-type': 'application/json', 'x-wc-webhook-signature': createHmac('sha256', secret).update(body).digest('base64') } });
	expect((await send(hooks[0], order('49.00'))).status()).toBe(200);
	expect((await send(hooks[0], order('49.00'))).status()).toBe(200);
	expect((await send(hooks[1], order('89.00'))).status()).toBe(200);
	expect((await send(hooks[1], order('89.00'), hooks[0].secret)).status()).toBe(401);
	await page.goto('/bookings?show=income');
	await expect(page.getByRole('status').first()).toContainText('2 Buchungen, davon zählen 138,00 €');
	await page.getByRole('searchbox').fill('Theme-Shop');
	await expect(page.getByRole('status').first()).toContainText('1 Buchung, davon zählen 89,00 €');
	await outside.dispose();
});

test('past orders are imported once', async ({ context }) => {
	const page = await signIn(context);
	await page.goto('/settings/connections');
	await page.getByRole('button', { name: 'Shop hinzufügen' }).click();
	await expect(panel(page).getByRole('button', { name: 'Startdatum wählen' })).toBeHidden();
	await panel(page).getByLabel('Name').fill('Plugin-Shop');
	await panel(page).getByLabel('Adresse', { exact: true }).fill('http://localhost:9202');
	await save(page, 'Shop speichern');
	const open = async () => {
		await page.getByRole('button', { name: 'Plugin-Shop' }).filter({ visible: true }).first().click();
		await panel(page).getByRole('button', { name: 'Startdatum wählen' }).click();
		await expect(panel(page).getByRole('heading', { name: 'Frühere Bestellungen importieren' })).toBeVisible();
	};
	const run = () => panel(page).getByRole('button', { name: 'Bestellungen importieren', exact: true }).click();
	await open();
	await expect(panel(page).getByLabel('Bezahlt oder erstattet seit')).toHaveValue(`${year}-01-01`);
	await run();
	await expect(panel(page).getByText('Gib den Verbraucherschlüssel ein.')).toBeVisible();
	expect((await panel(page).getByLabel('Verbraucherschlüssel').boundingBox())!.width).toBe((await panel(page).getByLabel('Bezahlt oder erstattet seit').boundingBox())!.width);
	const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
	expect(violations.map((v) => v.id)).toEqual([]);
	await panel(page).getByLabel('Verbraucherschlüssel').fill('ck_test');
	await panel(page).getByLabel('Verbraucher-Geheimnis').fill('wrong');
	await run();
	await expect(panel(page).getByText('WooCommerce hat den Schlüssel nicht akzeptiert.')).toBeVisible();
	// Without the first order, but with the refund for it
	await panel(page).getByLabel('Bezahlt oder erstattet seit').fill(`${year}-01-02`);
	await panel(page).getByLabel('Verbraucher-Geheimnis').fill('cs_test');
	await run();
	await expect(panel(page).getByText('60 neue Buchungen')).toBeVisible();
	await panel(page).getByRole('button', { name: 'Schließen' }).last().click();
	await closed(page);
	await open();
	await panel(page).getByLabel('Verbraucherschlüssel').fill('ck_test');
	await panel(page).getByLabel('Verbraucher-Geheimnis').fill('cs_test');
	await run();
	await expect(panel(page).getByText('Eine neue Buchung')).toBeVisible();
	const state = await (await page.request.get('/api/state')).json();
	expect(state.bookings.reduce((sum: number, b: { amount: number }) => sum + b.amount, 0)).toBe(59_600);
	expect(JSON.stringify(state)).not.toContain('cs_test');
	await panel(page).getByRole('button', { name: 'Schließen' }).last().click();
	await closed(page);
	// The refund has no page of its own, so both lead to the order
	await page.goto('/bookings');
	for (const title of ['Erstattung 1', 'Bestellung 1']) {
		await page.getByRole('searchbox').fill(title);
		await page.getByRole('button', { name: new RegExp(`${title}(?!\\d)`) }).filter({ visible: true }).last().click();
		await expect(panel(page).getByLabel('Woher kam das Geld?')).toHaveValue(title);
		await expect(panel(page).getByRole('link', { name: 'In WooCommerce öffnen' })).toHaveAttribute('href', 'http://localhost:9202/wp-admin/admin.php?page=wc-orders&action=edit&id=1');
		await panel(page).getByRole('button', { name: 'Schließen' }).click();
		await closed(page);
	}
});

test('Paperless brings receipts, and asks for what is missing', async ({ context, playwright }) => {
	const page = await signIn(context);
	await page.goto('/settings/connections');
	await page.getByRole('button', { name: 'Paperless hinzufügen' }).click();
	await panel(page).getByLabel('Name').fill('Paperless Firma');
	await panel(page).getByLabel('Adresse', { exact: true }).fill('http://localhost:9201/');
	await panel(page).getByLabel('API-Token').fill('wrong');
	await panel(page).getByRole('button', { name: 'Verbindung prüfen' }).click();
	await expect(panel(page).getByText('Paperless hat den Token nicht akzeptiert.')).toBeVisible();
	await panel(page).getByLabel('API-Token').fill('paperless-token');
	await panel(page).getByRole('button', { name: 'Verbindung prüfen' }).click();
	await expect(panel(page).getByText('Klappt.')).toBeVisible();
	await expect(panel(page).getByLabel('Betrag aus Zusatzfeld')).toHaveValue('Betrag');
	await panel(page).getByLabel('Datum der Zahlung aus').selectOption('');
	const url = await panel(page).getByLabel('Webhook-URL', { exact: true }).inputValue();
	const token = await panel(page).getByLabel('Webhook-Kopfzeile „X-Saldo-Token“', { exact: true }).inputValue();
	await save(page, 'Paperless speichern');
	const outside = await playwright.request.newContext();
	expect((await outside.post(url, { form: { doc_id: '7' }, headers: { 'x-saldo-token': token } })).status()).toBe(200);
	expect((await outside.post(url, { data: { doc_id: '8' }, headers: { 'x-saldo-token': token } })).status()).toBe(200);
	expect((await outside.post(url, { data: { doc_id: '8' }, headers: { 'x-saldo-token': 'wrong' } })).status()).toBe(401);
	await outside.dispose();
	await page.reload();
	// The same table as for the connections above it, and a list on the phone
	if (page.viewportSize()!.width >= 900) {
		const arrived = page.getByRole('region', { name: 'Zuletzt angekommen' }).getByRole('row');
		await expect(arrived).toHaveCount(3);
		await expect(arrived.filter({ hasText: 'Restaurant, Jahresplanung' })).toContainText('Gebucht');
	}
	await row(page, 'Restaurant, Jahresplanung').click();
	await expect(panel(page).getByLabel('Betrag')).toHaveValue(/^85/);
	// The document belongs to only one of them
	await panel(page).getByRole('button', { name: 'Duplizieren' }).click();
	await expect(panel(page).getByRole('heading', { name: 'Neue Buchung' })).toBeVisible();
	await expect(panel(page).getByLabel('Betrag')).toHaveValue(/^85/);
	await expect(panel(page).getByRole('link', { name: 'In Paperless öffnen' })).toBeHidden();
	await page.goto('/bookings?show=open');
	await row(page, 'Rechnung Webinar').click();
	await expect(panel(page).getByRole('link', { name: 'In Paperless öffnen' })).toHaveAttribute('href', 'http://localhost:9201/documents/8/details');
	// It turns out to be something that lasts for years
	await panel(page).getByRole('button', { name: 'Anschaffung' }).click();
	await panel(page).getByLabel('Betrag').fill('900');
	await save(page, 'Änderungen speichern');
	await expect(page.getByText('Es gibt nichts zu prüfen.')).toBeVisible();
	const state = await (await page.request.get('/api/state')).json();
	expect(state.assets).toHaveLength(1);
	expect(state.bookings.map((b: { title: string; amount: number }) => [b.title, b.amount])).toEqual([['Restaurant, Jahresplanung', 8500]]);
	expect(JSON.stringify(state)).not.toContain('paperless-token');
	await page.goto('/depreciation');
	await row(page, 'Rechnung Webinar').click();
	await expect(panel(page).getByRole('link', { name: 'In Paperless öffnen' })).toHaveAttribute('href', 'http://localhost:9201/documents/8/details');
});

test('Paperless can tell the category in a custom field', async ({ context, playwright }) => {
	const page = await signIn(context);
	await page.goto('/settings/connections');
	await page.getByRole('button', { name: 'Paperless hinzufügen' }).click();
	await panel(page).getByLabel('Adresse', { exact: true }).fill('http://localhost:9201');
	await panel(page).getByLabel('API-Token').fill('paperless-token');
	await panel(page).getByRole('button', { name: 'Verbindung prüfen' }).click();
	await expect(panel(page).getByText('Klappt.')).toBeVisible();
	await panel(page).getByLabel('Kategorie nach').selectOption({ label: 'Zusatzfeld „Kategorie“' });
	await expect(panel(page).getByText('Im Feld steht der Name der Kategorie')).toBeVisible();
	const url = await panel(page).getByLabel('Webhook-URL', { exact: true }).inputValue();
	const token = await panel(page).getByLabel('Webhook-Kopfzeile „X-Saldo-Token“', { exact: true }).inputValue();
	await save(page, 'Paperless speichern');
	const outside = await playwright.request.newContext();
	expect((await outside.post(url, { form: { doc_id: '9' }, headers: { 'x-saldo-token': token } })).status()).toBe(200);
	await outside.dispose();
	await page.reload();
	await page.getByRole('button', { name: 'Paperless', exact: true }).or(page.getByRole('button', { name: /^Paperless localhost/ })).filter({ visible: true }).first().click();
	await expect(panel(page).getByLabel('Kategorie nach')).toHaveValue('field:Kategorie');
	const state = await (await page.request.get('/api/state')).json();
	const byId = new Map(state.categories.map((c: { id: string; name: string }) => [c.id, c.name]));
	expect(state.bookings.map((b: { title: string; categoryId: string }) => [b.title, byId.get(b.categoryId)])).toEqual([['Serverrechnung', 'Hosting und Software']]);
});

test('several tables are imported, and nothing twice', async ({ context }) => {
	const page = await signIn(context);
	const files = [
		{ name: `Ausgaben ${year}.csv`, mimeType: 'text/csv', buffer: Buffer.from(`Datum;Was;Art;Brutto\n03.01.${year};Hosting;Hosting und Software;38,90\n04.01.${year};Zeitschrift;Abo;1.012,00\nkaputt;Porto;Bürobedarf;5\nkaputt;x;y;\n`) },
		{ name: `Einnahmen ${year}.csv`, mimeType: 'text/csv', buffer: Buffer.from(`Datum;Kunde;Betrag\n05.01.${year};Beispiel;2.000,00\n`) }
	];
	for (const result of ['4 neue Buchungen', 'Nichts Neues']) {
		await page.goto('/settings/import');
		await page.getByLabel('Dateien auswählen').setInputFiles(files);
		await expect(page.getByText('2 Mappen gefunden')).toBeVisible();
		await expect(page.getByText('Eine Zeile hat keinen brauchbaren Betrag')).toBeVisible();
		await expect(page.getByText('Eine Zeile hat kein Datum')).toBeVisible();
		await page.getByRole('button', { name: '4 Zeilen importieren' }).click();
		await expect(page.getByRole('heading', { name: result })).toBeVisible();
	}
	await page.goto('/bookings');
	await expect(page.getByRole('status').first()).toContainText('4 Buchungen');
	await row(page, 'Porto').click();
	await expect(panel(page).getByLabel('Bezahlt am')).toHaveValue(`${year}-12-31`);
	await expect(panel(page).getByLabel('Notiz')).toHaveValue(/kaputt\nKein Datum in der Tabelle/);
	await page.goto('/bookings?show=income');
	await expect(row(page, 'Beispiel')).toBeVisible();
	await expect(page.getByRole('status').first()).toContainText('1 Buchung, davon zählen 2.000,00 €');
	await page.goto('/tax');
	await expect(page.getByRole('row', { name: /Übrige unbeschränkt/ })).toContainText('1.012,00 €');
});

test('the chosen kind is what a sheet becomes', async ({ context }) => {
	const page = await signIn(context);
	await page.goto('/settings/import');
	await page.getByLabel('Dateien auswählen').setInputFiles([{ name: 'Tabelle.csv', mimeType: 'text/csv', buffer: Buffer.from(`Datum;Was;Betrag\n05.01.${year};Kunde A;200\n06.01.${year};Kunde B;300\n`) }]);
	const kind = page.getByLabel('Was aus Tabelle wird');
	await expect(kind).toHaveValue('expense');
	await page.getByRole('button', { name: '2 Zeilen importieren' }).click();
	await expect(page.getByRole('heading', { name: '2 neue Buchungen' })).toBeVisible();
	// Without a category it waits, but it is known to be an expense
	await page.goto('/bookings?show=open');
	await row(page, 'Kunde A').click();
	await expect(panel(page).getByRole('button', { name: 'Ausgabe', exact: true })).toHaveAttribute('aria-pressed', 'true');
	await page.goto('/settings/import');
	await page.getByLabel('Dateien auswählen').setInputFiles([{ name: 'Tabelle.csv', mimeType: 'text/csv', buffer: Buffer.from(`Datum;Was;Betrag\n05.01.${year};Kunde A;200\n06.01.${year};Kunde B;300\n`) }]);
	await kind.selectOption({ label: 'Einnahmen' });
	await page.getByRole('button', { name: '2 Zeilen importieren' }).click();
	await expect(page.getByRole('heading', { name: '2 vorhandene Buchungen ergänzt' })).toBeVisible();
	await page.goto('/bookings?show=open');
	await expect(page.getByText('Es gibt nichts zu prüfen.')).toBeVisible();
	await page.goto('/bookings?show=income');
	await expect(page.getByRole('status').first()).toContainText('2 Buchungen, davon zählen 500,00 €');
	await page.goto('/tax');
	await expect(page.getByRole('row', { name: /Betriebseinnahmen als/ })).toContainText('500,00 €');
});

test('purchases from tables of several years, and an own category', async ({ context }) => {
	const page = await signIn(context);
	const purchases = (y: number, months: string) => ({ name: `AfA ${y}.csv`, mimeType: 'text/csv', buffer: Buffer.from(`Was;Gekauft;Preis;Abschreibung\niPad;10.08.${year - 1} via Amazon;1.000,00;${months} Monat à 70 % auf 3 Jahre\n`) });
	const files = [purchases(year - 1, '1. – 5.'), purchases(year, '6. – 17.'), { name: 'Alt.csv', mimeType: 'text/csv', buffer: Buffer.from('Was;Betrag\nServer;120\n') }];
	await page.goto('/settings/import');
	await page.getByLabel('Dateien auswählen').setInputFiles(files);
	const submit = page.getByRole('button', { name: '2 Zeilen importieren' });
	await expect(page.getByText('Gib das Jahr für die Zeilen ohne Datum ein.')).toBeVisible();
	await page.getByLabel('Jahr für Zeilen ohne Datum').fill(String(year - 1));
	await expect(submit).toBeEnabled();
	await page.getByLabel('Kategorie', { exact: true }).selectOption({ label: 'Eigene Kategorie …' });
	await expect(submit).toBeDisabled();
	await page.getByLabel('Kategorie für alle Zeilen').fill('Altes Konto');
	for (const share of await page.getByRole('switch').all()) await share.click();
	await submit.click();
	await expect(page.getByRole('heading', { name: '2 neue Buchungen' })).toBeVisible();
	const state = await (await page.request.get('/api/state')).json();
	expect(state.assets).toEqual([expect.objectContaining({ title: 'iPad', cost: 100_000, share: 70, years: 3, date: `${year - 1}-08-10` })]);
	expect(state.bookings).toEqual([expect.objectContaining({ title: 'Server', date: `${year - 1}-12-31` })]);
	expect(state.categories.find((c: { id: string }) => c.id === state.bookings[0].categoryId).name).toBe('Altes Konto');
});

test('a copied amount is checked off until it changes', async ({ context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const page = await signIn(context);
	await book(page, 'Domain', '1.234,50', 'Hosting und Software');
	await page.goto('/tax');
	await page.getByRole('button', { name: 'Laufende EDV-Kosten kopieren' }).click();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('1234,50');
	await expect(page.getByText(/^1 von \d+ übertragen/)).toBeVisible();
	await page.reload();
	await expect(page.getByText(/^1 von \d+ übertragen/)).toBeVisible();
	await page.goto('/');
	await book(page, 'Noch eine Domain', '10', 'Hosting und Software');
	await page.goto('/tax');
	await expect(page.getByText(/^0 von \d+ übertragen/)).toBeVisible();
});

test('nobody else gets in', async ({ context, browser, baseURL }) => {
	const page = await signIn(context);
	await book(page, 'Geheim', '10', 'Bürobedarf');
	const other = await signIn(await browser.newContext());
	await other.goto('/bookings');
	await expect(other.getByText('noch keine Buchungen')).toBeVisible();
	// A request from another site, even with the cookie of the person
	const forged = await page.request.post('/auth/logout', { headers: { origin: 'https://evil.example.com' } });
	expect(forged.status()).toBe(403);
	expect((await page.request.delete('/api/records/booking/x')).status()).toBe(403);
	expect((await page.request.get('/api/state')).status()).toBe(200);
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Abmelden' }).click();
	await expect(page).toHaveURL('/sign-in');
	expect((await page.request.get(`${baseURL}/api/state`)).status()).toBe(401);
	await page.goto('/bookings');
	await expect(page).toHaveURL('/sign-in');
});

test('works in English and without problems for assistive technology', async ({ context }) => {
	const page = await signIn(context);
	await book(page, 'Restaurant', '85', 'Bewirtung');
	await book(page, 'Rechnung', '500', 'Aufträge', 'Einnahme');
	await add(page);
	await panel(page).getByRole('button', { name: 'Anschaffung', exact: true }).click();
	await panel(page).getByLabel('Was hast du angeschafft?').fill('Notebook');
	await panel(page).getByLabel('Betrag').fill('2.349');
	await save(page);
	const check = async (what: string) => {
		// Halfway through an animation, colors would be measured too pale
		await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
		const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
		expect(violations.map((v) => `${what}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), what).toBeLessThanOrEqual(0);
	};
	for (const scheme of ['light', 'dark'] as const) {
		await page.emulateMedia({ colorScheme: scheme });
		for (const path of ['/', '/bookings', '/depreciation', '/recurring', '/statistics', '/tax', '/tax?form=private', '/settings', '/settings/categories', '/settings/connections', '/settings/import']) {
			await page.goto(path);
			await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
			await check(`${scheme} ${path}`);
		}
		await page.goto('/');
		await add(page);
		await check(`${scheme} form`);
	}
	await page.goto('/settings');
	await page.getByRole('button', { name: 'English' }).click();
	await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
	await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});
