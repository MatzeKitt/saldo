import { goto } from '$app/navigation';
import { today } from '../domain/dates.ts';
import { isComplete, report, yearsWith } from '../domain/report.ts';
import type { Area, Asset, Booking, Category, Connection, Kind, Records, Recurring, State } from '../domain/types.ts';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import './locale.ts';

export class HttpError extends Error {
	constructor(
		readonly status: number,
		/** What the server gave as the reason, if anything. */
		readonly reason = ''
	) {
		super(`HTTP ${status} ${reason}`);
	}
}

const YEAR = 'saldo.year';

/** What gets sent to the server, without what only the server decides. */
type Input<K extends Kind> = Omit<Records[K], 'id' | 'source' | 'externalId' | 'createdAt' | 'review' | (K extends 'booking' ? 'area' | 'orderId' : never)> & (K extends 'asset' ? { /** The receipt it was before. */ bookingId?: string } : unknown);

const inputOf: { [K in Kind]: (r: Records[K]) => Input<K> } = {
	category: ({ name, area, target, share, tag }) => ({ name, area, target, share, tag }),
	booking: ({ date, title, amount, share, categoryId, note, occasion, guests, recurringId }) => ({ date, title, amount, share, categoryId, note, occasion, guests, recurringId }),
	asset: ({ date, title, cost, share, years, group, note, disposed }) => ({ date, title, cost, share, years, group, note, disposed }),
	recurring: ({ title, amount, share, categoryId, interval, anchor, next, note }) => ({ title, amount, share, categoryId, interval, anchor, next, note })
};

class App {
	user = $state.raw<State['user'] | null>(null);
	/** True once everything has arrived. */
	ready = $state(false);
	/** The first attempt to load failed. */
	failed = $state(false);

	categories = $state.raw<Category[]>([]);
	bookings = $state.raw<Booking[]>([]);
	assets = $state.raw<Asset[]>([]);
	recurring = $state.raw<Recurring[]>([]);
	connections = $state.raw<Connection[]>([]);

	#year = $state(Number(sessionStorage.getItem(YEAR)) || Number(today().slice(0, 4)));
	toast = $state.raw<{ text: string; undo?: () => void; problem: boolean; id: number } | null>(null);

	#started = false;
	#loading: Promise<void> | null = null;
	#toastTimer: ReturnType<typeof setTimeout> | undefined;

	#data = $derived({ bookings: this.bookings, assets: this.assets, categories: this.categories });
	years = $derived(yearsWith(this.#data, Number(today().slice(0, 4))));
	year = $derived(this.years.includes(this.#year) ? this.#year : Number(today().slice(0, 4)));
	isCurrent = $derived(this.year === Number(today().slice(0, 4)));
	report = $derived(report(this.#data, this.year));
	/** Newest first. */
	reports = $derived(this.years.map((y) => report(this.#data, y)));
	/** What still needs a person, from all years. */
	open = $derived(this.bookings.filter((b) => !isComplete(b)));
	/** The bookings of the year that count. */
	log = $derived(this.bookings.filter((b) => b.date.startsWith(`${this.year}-`) && isComplete(b)));
	byId = $derived(new Map(this.categories.map((c) => [c.id, c])));
	/** By name, as they are listed everywhere. */
	sorted = $derived(this.categories.toSorted((a, b) => a.name.localeCompare(b.name)));
	active = $derived(this.connections.filter((c) => !c.removed));

	chooseYear(year: number) {
		this.#year = year;
		sessionStorage.setItem(YEAR, String(year));
	}

	areaOf(b: Booking): Area {
		const category = b.categoryId ? this.byId.get(b.categoryId) : undefined;
		return category?.area ?? b.area ?? (this.connections.find((c) => c.id === b.source)?.type === 'woocommerce' ? 'income' : 'expense');
	}

	/** Where a booking came from, if not from a person. */
	sourceName(source: string): string {
		return source === 'import' ? m.imported_tag() : (this.connections.find((c) => c.id === source)?.name ?? '');
	}

	async start() {
		if (this.#started) return;
		this.#started = true;
		document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && this.refresh());
		// Shops and Paperless add bookings at any time
		setInterval(() => document.visibilityState === 'visible' && this.refresh(), 60_000);
		await this.retry();
		if (this.user) void this.request('/api/me', { method: 'PATCH', body: JSON.stringify({ locale: getLocale(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }) }).catch(() => {});
	}

	async retry() {
		this.failed = false;
		await this.load().catch(() => (this.failed = !this.ready));
	}

	/** In the background, where a problem is no news: the next try is close. */
	refresh() {
		void this.load().catch(() => {});
	}

	load(): Promise<void> {
		this.#loading ??= this.#load().finally(() => (this.#loading = null));
		return this.#loading;
	}

	async #load() {
		const s = (await this.request('/api/state')) as State;
		this.user = s.user;
		this.categories = s.categories;
		this.bookings = s.bookings;
		this.assets = s.assets;
		this.recurring = s.recurring;
		this.connections = s.connections;
		this.ready = true;
	}

	async request(path: string, options: RequestInit = {}): Promise<unknown> {
		let response: Response;
		try {
			response = await fetch(path, { signal: AbortSignal.timeout(30_000), ...options, headers: { 'content-type': 'application/json', ...options.headers } });
		} catch {
			throw new HttpError(0);
		}
		if (response.status === 401) await goto('/sign-in', { replace: true });
		if (!response.ok) throw new HttpError(response.status, ((await response.json().catch(() => null)) as { message?: string } | null)?.message);
		return response.status === 204 ? null : response.json();
	}

	/** Changes something on the server and shows the result. Says what went wrong and returns false if it didn't work. */
	async change(work: () => Promise<unknown>): Promise<boolean> {
		try {
			await work();
		} catch (error) {
			const status = error instanceof HttpError ? error.status : -1;
			this.notify(status === 0 ? m.no_connection() : status === 409 && error instanceof HttpError && error.reason === 'used' ? m.category_used() : m.save_failed(), { problem: true });
			return false;
		}
		// A load that began before the change could still bring the old state
		await this.#loading?.catch(() => {});
		await this.load().catch(() => {});
		return true;
	}

	put = <K extends Kind>(kind: K, id: string, data: Input<K>) => this.request(`/api/records/${kind}/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(data) });
	delete = (kind: Kind, id: string) => this.request(`/api/records/${kind}/${encodeURIComponent(id)}`, { method: 'DELETE' });

	/** Deletes right away and offers to undo it, instead of asking first. */
	async remove<K extends Kind>(kind: K, record: Records[K], text: string): Promise<boolean> {
		const ok = await this.change(() => this.delete(kind, record.id));
		if (ok) this.notify(text, { undo: () => void this.change(() => this.put(kind, record.id, inputOf[kind](record))) });
		return ok;
	}

	async signOut() {
		await this.request('/auth/logout', { method: 'POST' });
		sessionStorage.removeItem(YEAR);
		location.href = '/sign-in';
	}

	notify(text: string, { undo, problem = false }: { undo?: () => void; problem?: boolean } = {}) {
		this.toast = { text, problem, id: Math.random(), undo: undo && (() => ((this.toast = null), undo())) };
		this.releaseToast();
	}
	holdToast() {
		clearTimeout(this.#toastTimer);
	}
	releaseToast() {
		clearTimeout(this.#toastTimer);
		this.#toastTimer = setTimeout(() => (this.toast = null), this.toast?.undo || this.toast?.problem ? 8000 : 4000);
	}
}

export const app = new App();
