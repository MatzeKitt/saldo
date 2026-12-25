import { json } from '@sveltejs/kit';
import { answer, body } from '#lib/server/answer.ts';
import { paperlessFields } from '#lib/server/connections.ts';
import { getDb } from '#lib/server/db/index.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ locals, request }) => answer(async () => json(await paperlessFields(getDb(), locals.user.id, await body(request))));
