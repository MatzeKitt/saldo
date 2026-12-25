import type { user } from '#lib/server/db/schema.ts';

declare global {
	namespace App {
		interface Locals {
			user: typeof user.$inferSelect;
		}
		interface PageState {
			/** The open panel. Lives in the history, so going back closes it. */
			panel?:
				| { name: 'booking'; id?: string; type?: string; repeat?: boolean }
				| { name: 'asset'; id: string }
				| { name: 'copy'; of: 'booking' | 'asset'; id: string }
				| { name: 'recurring'; id: string }
				| { name: 'category'; id?: string }
				| { name: 'paperless'; id?: string }
				| { name: 'woocommerce'; id?: string }
				| { name: 'orders'; id: string }
				| { name: 'years' }
				| { name: 'menu' };
		}
	}
}

export {};
