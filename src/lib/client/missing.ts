import type { Booking } from '../domain/types.ts';
import { m } from '../paraglide/messages.js';

/** What keeps a booking from counting. */
export const missing = (b: Pick<Booking, 'amount' | 'categoryId'>) => (b.amount === null ? m.missing_amount() : b.categoryId === null ? m.missing_category() : m.needs_look());
