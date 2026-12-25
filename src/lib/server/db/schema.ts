import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import type { PaperlessConfig, ShopConfig } from '../../domain/types.ts';

export const user = sqliteTable('user', {
	/** The subject from the sign-in provider. */
	id: text().primaryKey(),
	name: text().notNull(),
	/** For the titles of orders, which the server writes. */
	locale: text({ enum: ['de', 'en'] }).notNull().default('de'),
	/** Recurring payments are booked by the date where this person is. */
	timeZone: text().notNull().default('Europe/Berlin'),
	createdAt: integer().notNull()
});

const owner = () => text().notNull().references(() => user.id, { onDelete: 'cascade' });

export const session = sqliteTable('session', {
	/** SHA-256 of the cookie, so a copy of the database can't be used to sign in. */
	hash: text().primaryKey(),
	userId: owner(),
	expiresAt: integer().notNull()
});

export const category = sqliteTable(
	'category',
	{
		userId: owner(),
		id: text().notNull(),
		name: text().notNull(),
		area: text({ enum: ['income', 'expense', 'private'] }).notNull(),
		target: text().notNull(),
		share: integer().notNull(),
		tag: text().notNull()
	},
	(t) => [primaryKey({ columns: [t.userId, t.id] })]
);

export const booking = sqliteTable(
	'booking',
	{
		userId: owner(),
		id: text().notNull(),
		date: text().notNull(),
		title: text().notNull(),
		amount: integer(),
		categoryId: text(),
		/** What it is while the category is missing. Null if nobody knows. */
		area: text({ enum: ['income', 'expense', 'private'] }),
		note: text().notNull(),
		occasion: text().notNull(),
		guests: text().notNull(),
		recurringId: text(),
		source: text().notNull(),
		externalId: text(),
		/** Only for refunds: the ID of the order, because a shop has no page for the refund itself. */
		orderId: integer(),
		/** Percent that counts, if it differs from the category. */
		share: integer(),
		/** Arrived by itself and waits for a look. Doesn't count until then. */
		review: integer({ mode: 'boolean' }).notNull().default(false),
		createdAt: integer().notNull(),
		/** Deleted ones stay, so a shop or an import that reports them again doesn't bring them back. Only a changed document does. */
		deletedAt: integer()
	},
	(t) => [
		primaryKey({ columns: [t.userId, t.id] }),
		index('booking_date').on(t.userId, t.date),
		uniqueIndex('booking_external').on(t.userId, t.source, t.externalId)
	]
);

export const asset = sqliteTable(
	'asset',
	{
		userId: owner(),
		id: text().notNull(),
		title: text().notNull(),
		date: text().notNull(),
		cost: integer().notNull(),
		years: integer().notNull(),
		/** Percent used for the business. */
		share: integer().notNull().default(100),
		group: text({ enum: ['office', 'other', 'vehicle', 'intangible'] }).notNull(),
		note: text().notNull(),
		disposed: text(),
		source: text().notNull(),
		externalId: text(),
		deletedAt: integer()
	},
	(t) => [primaryKey({ columns: [t.userId, t.id] }), uniqueIndex('asset_external').on(t.userId, t.source, t.externalId)]
);

export const recurring = sqliteTable(
	'recurring',
	{
		userId: owner(),
		id: text().notNull(),
		title: text().notNull(),
		amount: integer().notNull(),
		share: integer(),
		categoryId: text().notNull(),
		interval: text({ enum: ['monthly', 'quarterly', 'halfyearly', 'yearly'] }).notNull(),
		anchor: text().notNull(),
		next: text().notNull(),
		note: text().notNull()
	},
	(t) => [primaryKey({ columns: [t.userId, t.id] })]
);

export const connection = sqliteTable('connection', {
	/** Part of the webhook address, so it is unique across all people. */
	id: text().primaryKey(),
	userId: owner(),
	type: text({ enum: ['paperless', 'woocommerce'] }).notNull(),
	name: text().notNull(),
	url: text().notNull(),
	/** For reading from Paperless. Never sent back to the browser. */
	token: text().notNull(),
	secret: text().notNull(),
	config: text({ mode: 'json' }).$type<PaperlessConfig | ShopConfig>().notNull(),
	createdAt: integer().notNull(),
	lastAt: integer(),
	problem: text({ enum: ['unreachable', 'denied', 'unexpected'] }),
	removedAt: integer()
});
