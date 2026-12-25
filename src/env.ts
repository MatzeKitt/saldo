import { defineEnvVars } from '@sveltejs/kit/env';
import { building } from '$app/env';

const required = (value: string | undefined) => {
	if (!value && !building) throw new Error('must be set, see .env.example');
	return value ?? '';
};

export const variables = defineEnvVars({
	ORIGIN: { description: 'Public address, such as https://saldo.example.com', schema: required },
	OIDC_ISSUER: { description: 'Address of your OpenID Connect provider', schema: required },
	OIDC_CLIENT_ID: { description: 'Client ID from the provider', schema: required },
	OIDC_CLIENT_SECRET: { description: 'Client secret from the provider', schema: required },
	OIDC_NAME: {
		description: 'What the sign-in button calls the provider',
		public: true,
		schema: (value: string | undefined) => value?.trim() || 'Pocket ID'
	},
	DATA_DIR: {
		description: 'Folder for the database file',
		schema: (value: string | undefined) => value || './data'
	}
});
