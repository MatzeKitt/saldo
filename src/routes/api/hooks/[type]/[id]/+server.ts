import { receiveDocument, receiveOrder } from '#lib/server/connections.ts';
import { getDb } from '#lib/server/db/index.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request }) => {
	const body = await request.text();
	const { headers } = request;
	let status = 404;
	if (params.type === 'woocommerce') status = receiveOrder(getDb(), params.id, body, headers.get('x-wc-webhook-signature'));
	if (params.type === 'paperless') status = await receiveDocument(getDb(), params.id, body, headers.get('x-saldo-token'));
	return new Response(null, { status });
};
