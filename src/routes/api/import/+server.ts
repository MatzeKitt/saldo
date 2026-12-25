import { json } from '@sveltejs/kit';
import { answer, body } from '#lib/server/answer.ts';
import { getDb } from '#lib/server/db/index.ts';
import { importRows } from '#lib/server/records.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ locals, request }) => answer(async () => json(importRows(getDb(), locals.user.id, await body(request))));
