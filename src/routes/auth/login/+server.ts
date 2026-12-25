import { ORIGIN } from '$app/env/private';
import { redirect } from '@sveltejs/kit';
import { getConfig, oidc, redirectUri } from '#lib/server/oidc.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ cookies }) => {
	let config;
	try {
		config = await getConfig();
	} catch (error) {
		console.error('The sign-in provider could not be reached', error);
		redirect(303, '/sign-in?error=unreachable');
	}
	const verifier = oidc.randomPKCECodeVerifier();
	const state = oidc.randomState();
	const nonce = oidc.randomNonce();
	cookies.set('saldo_oidc', JSON.stringify({ verifier, state, nonce }), {
		path: '/auth',
		httpOnly: true,
		sameSite: 'lax',
		secure: ORIGIN.startsWith('https:'),
		maxAge: 600
	});
	redirect(
		303,
		oidc.buildAuthorizationUrl(config, {
			redirect_uri: redirectUri(),
			scope: 'openid profile',
			code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
			code_challenge_method: 'S256',
			state,
			nonce
		}).href,
		{ external: true }
	);
};
