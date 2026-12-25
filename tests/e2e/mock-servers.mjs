// Stand-ins for the sign-in provider (9200), Paperless-ngx (9201), and WooCommerce (9202), just real enough for the tests and the demo
import { createServer } from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

const PORT = Number(process.env.MOCK_PORT ?? 9200);
const ISSUER = `http://localhost:${PORT}`;
const { publicKey, privateKey } = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256', use: 'sig' };
const codes = new Map();
const json = (res, body, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));

createServer(async (req, res) => {
	const url = new URL(req.url, ISSUER);
	if (url.pathname === '/.well-known/openid-configuration') {
		return json(res, {
			issuer: ISSUER,
			authorization_endpoint: `${ISSUER}/authorize`,
			token_endpoint: `${ISSUER}/token`,
			jwks_uri: `${ISSUER}/jwks`,
			userinfo_endpoint: `${ISSUER}/userinfo`,
			response_types_supported: ['code'],
			subject_types_supported: ['public'],
			id_token_signing_alg_values_supported: ['RS256'],
			code_challenge_methods_supported: ['S256']
		});
	}
	if (url.pathname === '/jwks') return json(res, { keys: [jwk] });
	if (url.pathname === '/authorize') {
		// MOCK_USER signs in everyone else, for trying the app by hand
		const user = /mock_user=([^;]+)/.exec(req.headers.cookie ?? '')?.[1] ?? process.env.MOCK_USER;
		const target = new URL(url.searchParams.get('redirect_uri'));
		target.searchParams.set('state', url.searchParams.get('state'));
		if (user) {
			const code = crypto.randomUUID();
			codes.set(code, { user, nonce: url.searchParams.get('nonce') });
			target.searchParams.set('code', code);
		} else target.searchParams.set('error', 'access_denied');
		return res.writeHead(302, { location: target.href }).end();
	}
	if (url.pathname === '/token') {
		let body = '';
		for await (const chunk of req) body += chunk;
		const grant = codes.get(new URLSearchParams(body).get('code'));
		if (!grant) return json(res, { error: 'invalid_grant' }, 400);
		// Some providers keep the name out of the ID token
		const profile = grant.user.startsWith('slim-') ? {} : { name: 'Test Person' };
		const idToken = await new SignJWT({ nonce: grant.nonce, ...profile })
			.setProtectedHeader({ alg: 'RS256', kid: 'test' })
			.setIssuer(ISSUER)
			.setAudience('saldo')
			.setSubject(grant.user)
			.setIssuedAt()
			.setExpirationTime('5m')
			.sign(privateKey);
		return json(res, { access_token: grant.user, token_type: 'Bearer', expires_in: 300, id_token: idToken });
	}
	if (url.pathname === '/userinfo') {
		const sub = req.headers.authorization?.replace('Bearer ', '');
		return sub?.startsWith('slim-private-') ? json(res, {}, 500) : json(res, { sub, given_name: 'Slim', family_name: 'Person' });
	}
	res.writeHead(404).end();
}).listen(PORT, '127.0.0.1');

const names = { 'tags/1': 'bewirtung', 'tags/2': 'Eingang' };
const documents = {
	7: { title: 'Restaurant, Jahresplanung', created: '2026-12-18', tags: [1, 2], custom_fields: [{ field: 1, value: 'EUR85.00' }] },
	8: { title: 'Rechnung Webinar', created: '2026-12-22', tags: [2], custom_fields: [] },
	9: { title: 'Serverrechnung', created: '2026-12-23', tags: [1], custom_fields: [{ field: 1, value: 'EUR12.00' }, { field: 3, value: 'a1' }] }
};
createServer((req, res) => {
	if (req.headers.authorization !== 'Token paperless-token') return json(res, { detail: 'Invalid token.' }, 401);
	const path = new URL(req.url, `http://localhost:${PORT + 1}`).pathname.replace(/^\/api\/|\/$/g, '');
	if (path === 'custom_fields') return json(res, { results: [{ id: 1, name: 'Betrag', data_type: 'monetary' }, { id: 2, name: 'Bezahlt am', data_type: 'date' }, { id: 3, name: 'Kategorie', data_type: 'select', extra_data: { select_options: [{ id: 'a1', label: 'Hosting und Software' }] } }] });
	if (names[path]) return json(res, { name: names[path] });
	const id = /^documents\/(\d+)$/.exec(path)?.[1];
	return documents[id] ? json(res, { id: Number(id), document_type: null, ...documents[id] }) : json(res, {}, 404);
}).listen(PORT + 1, '127.0.0.1');

// 60 orders, one a day since January 1 of this year, so they come on two pages
const year = new Date().getFullYear();
const orders = Array.from({ length: 60 }, (_, i) => {
	const paid = new Date(Date.UTC(year, 0, 1 + i, 10)).toISOString().slice(0, 19);
	return { id: i + 1, number: String(i + 1), status: 'completed', currency: 'EUR', total: '10.00', date_paid_gmt: paid, date_modified_gmt: paid, refunds: i ? [] : [{ id: 100, reason: '', total: '-4.00' }] };
});
createServer((req, res) => {
	if (req.headers.authorization !== `Basic ${Buffer.from('ck_test:cs_test').toString('base64')}`) return json(res, { code: 'woocommerce_rest_cannot_view' }, 401);
	const url = new URL(req.url, `http://localhost:${PORT + 2}`);
	const path = url.pathname.replace('/wp-json/wc/v3/', '');
	if (path === 'orders/1/refunds') return json(res, [{ id: 100, date_created_gmt: `${year}-01-05T10:00:00` }]);
	if (path !== 'orders') return json(res, {}, 404);
	const size = Number(url.searchParams.get('per_page'));
	const start = (Number(url.searchParams.get('page')) - 1) * size;
	res.setHeader('x-wp-totalpages', Math.ceil(orders.length / size));
	json(res, orders.slice(start, start + size));
}).listen(PORT + 2, '127.0.0.1');
