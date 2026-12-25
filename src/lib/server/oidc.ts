import { OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_ISSUER, ORIGIN } from '$app/env/private';
import * as oidc from 'openid-client';

export const redirectUri = () => new URL('/auth/callback', ORIGIN).href;

let config: Promise<oidc.Configuration> | undefined;

/** Read once from the provider. A failed attempt isn't kept, so signing in works again once it is back. */
export function getConfig() {
	config ??= (() => {
		const issuer = new URL(OIDC_ISSUER);
		const local = issuer.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(issuer.hostname);
		return oidc.discovery(issuer, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, undefined, {
			execute: local ? [oidc.allowInsecureRequests] : []
		});
	})().catch((error) => {
		config = undefined;
		throw error;
	});
	return config;
}

type Profile = Record<string, unknown>;

const nameFrom = (p: Profile) => {
	const text = (key: string) => (typeof p[key] === 'string' ? p[key].trim() : '');
	return text('name') || [text('given_name'), text('family_name')].filter(Boolean).join(' ') || text('preferred_username') || text('nickname');
};

/** Many providers keep the name out of the ID token, and only tell it when asked for the profile. */
export async function displayName(claims: Profile & { sub: string }, accessToken: string): Promise<string> {
	if (typeof claims.name === 'string' && claims.name.trim()) return claims.name.trim();
	try {
		return nameFrom({ ...claims, ...(await oidc.fetchUserInfo(await getConfig(), accessToken, claims.sub)) });
	} catch (error) {
		// A missing name is no reason to keep someone out
		console.warn('The provider did not share a profile:', error instanceof Error ? error.message : error);
		return nameFrom(claims);
	}
}

export { oidc };
