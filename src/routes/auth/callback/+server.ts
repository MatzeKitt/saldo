import { ORIGIN } from '$app/env/private';
import { redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { getDb } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema.ts';
import { displayName, getConfig, oidc, redirectUri } from '#lib/server/oidc.ts';
import { seedCategories } from '#lib/server/records.ts';
import { createSession } from '#lib/server/session.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ cookies, request, url }) => {
	const stored = cookies.get('saldo_oidc');
	cookies.delete('saldo_oidc', { path: '/auth' });
	let claims;
	let name;
	try {
		const { verifier, state, nonce } = JSON.parse(stored ?? '');
		const current = new URL(redirectUri());
		current.search = url.search;
		const tokens = await oidc.authorizationCodeGrant(await getConfig(), current, {
			pkceCodeVerifier: verifier,
			expectedState: state,
			expectedNonce: nonce,
			idTokenExpected: true
		});
		claims = tokens.claims()!;
		name = await displayName(claims, tokens.access_token);
	} catch (error) {
		console.error('Sign-in failed', error);
		redirect(303, '/sign-in?error=failed');
	}
	const db = getDb();
	const known = db.select({ id: user.id }).from(user).where(eq(user.id, claims.sub)).get();
	const locale = /^en\b/i.test(request.headers.get('accept-language') ?? '') ? 'en' : 'de';
	const row = db.insert(user).values({ id: claims.sub, name, locale, createdAt: Date.now() });
	// A name from an earlier sign-in is better than none
	(name ? row.onConflictDoUpdate({ target: user.id, set: { name } }) : row.onConflictDoNothing()).run();
	if (!known) seedCategories(db, claims.sub, locale);
	createSession(db, cookies, claims.sub, ORIGIN.startsWith('https:'));
	redirect(303, '/');
};
