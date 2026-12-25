import { eq } from 'drizzle-orm';
import * as v from 'valibot';
import { isTimeZone } from '#lib/domain/dates.ts';
import { answer, body, done } from '#lib/server/answer.ts';
import { getDb } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema.ts';
import { parse } from '#lib/server/records.ts';
import type { RequestHandler } from './$types';

const schema = v.object({ locale: v.picklist(['de', 'en']), timeZone: v.pipe(v.string(), v.maxLength(60), v.check(isTimeZone)) });

export const PATCH: RequestHandler = ({ locals, request }) =>
	answer(async () => {
		getDb().update(user).set(parse(schema, await body(request))).where(eq(user.id, locals.user.id)).run();
		return done();
	});
