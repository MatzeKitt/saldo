import { getDb } from '#lib/server/db/index.ts';
import { endSession } from '#lib/server/session.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ cookies }) => {
	endSession(getDb(), cookies);
	return new Response(null, { status: 204 });
};
