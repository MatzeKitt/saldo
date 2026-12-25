import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { readState } from '#lib/server/records.ts';
import type { RequestHandler } from './$types';

/** Everything at once. Even many years of bookings are smaller than one photo. */
export const GET: RequestHandler = ({ locals }) => json(readState(getDb(), locals.user));
