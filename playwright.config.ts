import { defineConfig, devices } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url = 'http://localhost:4273';

export default defineConfig({
	testDir: 'tests/e2e',
	fullyParallel: true,
	workers: '40%',
	timeout: 20_000,
	expect: { timeout: 5_000 },
	reporter: 'line',
	use: { baseURL: url, locale: 'de-DE', timezoneId: 'Europe/Berlin', trace: 'retain-on-failure' },
	projects: [
		{ name: 'desktop', use: { ...devices['Desktop Chrome'], locale: 'de-DE', viewport: { width: 1360, height: 900 } } },
		{ name: 'phone', use: { ...devices['Pixel 7'], locale: 'de-DE', viewport: { width: 390, height: 844 } } }
	],
	webServer: [
		{ command: 'node tests/e2e/mock-servers.mjs', url: 'http://localhost:9200/jwks', reuseExistingServer: false },
		{
			command: 'node build',
			url: `${url}/sign-in`,
			reuseExistingServer: false,
			env: { PORT: '4273', ORIGIN: url, OIDC_ISSUER: 'http://localhost:9200', OIDC_CLIENT_ID: 'saldo', OIDC_CLIENT_SECRET: 'secret', OIDC_NAME: 'Mock ID', DATA_DIR: mkdtempSync(join(tmpdir(), 'saldo-test-')) }
		}
	]
});
