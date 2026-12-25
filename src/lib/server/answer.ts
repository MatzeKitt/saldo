import { error } from '@sveltejs/kit';
import { Refused } from './records.ts';

/** Runs a change and turns a refusal into an answer with its reason. */
export async function answer<T>(work: () => T | Promise<T>): Promise<T> {
	try {
		return await work();
	} catch (e) {
		if (e instanceof Refused) error(e.status, e.reason);
		throw e;
	}
}

export const body = (request: Request): Promise<unknown> => request.json().catch(() => null);
export const done = () => new Response(null, { status: 204 });
