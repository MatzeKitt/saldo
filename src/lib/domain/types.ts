import type { Interval } from './dates.ts';

export const AREAS = ['income', 'expense', 'private'] as const;
export type Area = (typeof AREAS)[number];

export interface Category {
	id: string;
	name: string;
	area: Area;
	/** For the EÜR the number of the field (Kennzahl), which stays the same while lines move. Otherwise the form. */
	target: string;
	/** How much of each booking counts, in percent. */
	share: number;
	/** Documents with this tag, type, or value of a custom field in Paperless get this category. */
	tag: string;
}

export interface Booking {
	id: string;
	/** The day the money moved, which is what counts for the EÜR. */
	date: string;
	title: string;
	/** In cents. Null until somebody fills in what a document didn't tell. Negative for refunds. */
	amount: number | null;
	categoryId: string | null;
	/** What it is while the category is missing. */
	area: Area | null;
	note: string;
	/** Only for meals, where the tax office asks for the reason and the guests. */
	occasion: string;
	guests: string;
	/** Percent that counts, if it differs from the category. */
	share: number | null;
	recurringId: string | null;
	/** Empty if entered by hand, 'import', or the ID of a connection. */
	source: string;
	externalId: string | null;
	/** The order a refund belongs to, by its ID in the shop. */
	orderId: number | null;
	/** Arrived by itself and waits for a look. */
	review: boolean;
	createdAt: number;
}

export const ASSET_GROUPS = ['office', 'other', 'vehicle', 'intangible'] as const;
export type AssetGroup = (typeof ASSET_GROUPS)[number];

export interface Asset {
	id: string;
	title: string;
	date: string;
	/** The full price. */
	cost: number;
	years: number;
	/** Percent used for the business. Only this part is depreciated. */
	share: number;
	group: AssetGroup;
	note: string;
	/** The day it was sold, given away, or thrown out. */
	disposed: string | null;
	source: string;
	externalId: string | null;
}

export interface Recurring {
	id: string;
	title: string;
	amount: number;
	share: number | null;
	categoryId: string;
	interval: Interval;
	/** Dates are counted from here, which keeps the 31st across shorter months. */
	anchor: string;
	next: string;
	note: string;
}

export interface PaperlessConfig {
	/** Names of custom fields in Paperless. */
	amountField: string;
	/** Empty: the date of the document. */
	dateField: string;
	categoryBy: 'tag' | 'type' | 'field';
	/** Only for 'field'. Missing in connections from before it could be chosen. */
	categoryField?: string;
	/** Off: every document waits for a look first. */
	direct: boolean;
}

export interface ShopConfig {
	categoryId: string;
	countFrom: 'processing' | 'completed';
	refunds: boolean;
}

export type ConnectionProblem = 'unreachable' | 'denied' | 'unexpected';

interface ConnectionBase {
	id: string;
	name: string;
	url: string;
	/** Shared with the other side, so only it can report something. */
	secret: string;
	lastAt: number | null;
	problem: ConnectionProblem | null;
	/** Removed ones stay known, so their bookings still say where they came from. */
	removed: boolean;
}
export type PaperlessConnection = ConnectionBase & { type: 'paperless'; config: PaperlessConfig };
export type ShopConnection = ConnectionBase & { type: 'woocommerce'; config: ShopConfig };
export type Connection = PaperlessConnection | ShopConnection;

export interface Records {
	category: Category;
	booking: Booking;
	asset: Asset;
	recurring: Recurring;
}
export type Kind = keyof Records;

export interface State {
	user: { id: string; name: string };
	categories: Category[];
	bookings: Booking[];
	assets: Asset[];
	recurring: Recurring[];
	connections: Connection[];
}
