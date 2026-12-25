import { building } from '$app/env';
import { ORIGIN } from '$app/env/private';
import { error } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { getDb } from '#lib/server/db/index.ts';
import { startScheduler } from '#lib/server/scheduler.ts';
import { readSession } from '#lib/server/session.ts';

const running = globalThis as { stopScheduler?: () => void };

export const init: ServerInit = () => {
	if (building) return;
	running.stopScheduler?.();
	running.stopScheduler = startScheduler(getDb());
};

export const handle: Handle = async ({ event, resolve }) => {
	const { pathname } = event.url;
	// Paperless and WooCommerce have no session. They prove who they are with their secret
	const hook = pathname.startsWith('/api/hooks/');
	// A page on another site can make a browser send a request, but not without telling where it comes from
	if (!hook && !['GET', 'HEAD', 'OPTIONS'].includes(event.request.method) && event.request.headers.get('origin') !== new URL(ORIGIN).origin) error(403, 'Wrong origin');
	if (pathname.startsWith('/api/') && !hook) {
		const user = readSession(getDb(), event.cookies, ORIGIN.startsWith('https:'));
		if (!user) error(401, 'Not signed in');
		event.locals.user = user;
	}
	const response = await resolve(event);
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'same-origin');
	if (pathname.startsWith('/api/')) response.headers.set('Cache-Control', 'no-store');
	return response;
};
