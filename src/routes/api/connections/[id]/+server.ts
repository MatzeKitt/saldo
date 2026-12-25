import { answer, body, done } from '#lib/server/answer.ts';
import { removeConnection, saveConnection } from '#lib/server/connections.ts';
import { getDb } from '#lib/server/db/index.ts';
import type { RequestHandler } from './$types';

export const PUT: RequestHandler = ({ locals, params, request }) =>
	answer(async () => {
		saveConnection(getDb(), locals.user.id, params.id, await body(request));
		return done();
	});

export const DELETE: RequestHandler = ({ locals, params }) => {
	removeConnection(getDb(), locals.user.id, params.id);
	return done();
};
