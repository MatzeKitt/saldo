import { error } from '@sveltejs/kit';
import { answer, body, done } from '#lib/server/answer.ts';
import { getDb } from '#lib/server/db/index.ts';
import { isKind, remove, save } from '#lib/server/records.ts';
import { runSchedule } from '#lib/server/scheduler.ts';
import type { RequestHandler } from './$types';

export const PUT: RequestHandler = ({ locals, params, request }) =>
	answer(async () => {
		if (!isKind(params.kind)) error(404, 'Unknown kind');
		save(getDb(), locals.user.id, params.kind, params.id, await body(request));
		// One that is due today is there right away
		if (params.kind === 'recurring') runSchedule(getDb());
		return done();
	});

export const DELETE: RequestHandler = ({ locals, params }) =>
	answer(() => {
		if (!isKind(params.kind)) error(404, 'Unknown kind');
		remove(getDb(), locals.user.id, params.kind, params.id);
		return done();
	});
