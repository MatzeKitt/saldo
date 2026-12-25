import { json } from '@sveltejs/kit';
import { answer, body } from '#lib/server/answer.ts';
import { importOrders } from '#lib/server/connections.ts';
import { getDb } from '#lib/server/db/index.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ locals, params, request }) => answer(async () => json(await importOrders(getDb(), locals.user.id, params.id, await body(request))));
