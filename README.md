<div align="center">
	<picture>
		<source media="(prefers-color-scheme: dark)" srcset="static/icons/icon-512-light.png">
		<img src="static/icons/icon-512.png" alt="Saldo logo" height="128" width="128">
	</picture>

<h1>Saldo</h1>

<p>Keeps track of income and expenses through the year, so the German income tax return is quick to fill in: Anlage EÜR, Anlage AVEÜR, and private deductions, line by line as ELSTER asks for them.</p>

<p>
	<picture>
		<source media="(prefers-color-scheme: dark)" srcset=".github/assets/saldo-overview-dark.png">
		<img src=".github/assets/saldo-overview.png" alt="Overview in Saldo with the profit of the year so far, income and expenses by month, the totals for each tax form, and the latest bookings." height="400" width="604">
	</picture>
	<picture>
		<source media="(prefers-color-scheme: dark)" srcset=".github/assets/saldo-tax-dark.png">
		<img src=".github/assets/saldo-tax.png" alt="Tax return page on a phone, with the line numbers of Anlage EÜR, their amounts, and a button to copy each one." height="400" width="174">
	</picture>
</p>
</div>

- Business meals count with 70 percent, the rest is listed as not deductible.
- Purchases are depreciated over as many years as you say, by month and for all years ahead.
- Recurring payments book themselves.
- Receipts arrive from Paperless-ngx, orders from WooCommerce. Connect as many of both as you need. Every booking links back to its document or order.
- Existing tables can be imported from Numbers, Excel, or CSV files.

Saldo is made for people who use the small business rule (Kleinunternehmer, § 19 UStG). It doesn't handle VAT and doesn't write invoices. It adds up figures and is no tax advice.

## Set up

You need Docker, an HTTPS proxy, and an OpenID Connect provider for signing in, such as [Pocket ID](https://pocket-id.org), Authelia, Authentik, or Keycloak. Saldo has no passwords of its own.

1. In your provider, create an OIDC client with the callback URL `https://saldo.example.com/auth/callback`. If it asks, choose a confidential client, the authorization code flow, the scopes `openid` and `profile`, and `client_secret_post` for sending the secret. PKCE (S256) is always used. Everyone who may use this client can sign in and gets their own, empty books. Restrict it to people you trust, for example with a group: with a Paperless connection, they can make the server send requests to any address it can reach, also in your own network.
2. Copy `.env.example` to `.env` and fill it in. With a provider other than Pocket ID, set `OIDC_NAME`, so the sign-in button shows its name.
3. Run `docker compose up -d --build`.
4. Point your proxy to `127.0.0.1:3000`.

### Use the published image

With every release, GitHub Actions builds an image for x86 and ARM64 and publishes it to the GitHub registry, so you don't have to build it yourself. On your server, replace `build: .` in `compose.yaml` with `image: ghcr.io/matzekitt/saldo:latest`. It then only needs `compose.yaml` and `.env`, and starts with `docker compose up -d`.

To stay on one version, use its number instead of `latest`, such as `0.4.0`, or `0.4` for all of its bug fixes.

### Make the webhooks reachable

Behind the proxy, `/api/hooks/` has to be reachable for Paperless-ngx and your shops. Everything else can stay in your own network.

### Connect Paperless-ngx

Settings, then Connections, then Add Paperless. Enter the address and an API token with read access, and choose the custom field that holds the amount. Then create a workflow in Paperless:

- **Triggers:** document added and document updated. Limit both to receipts, for example with a tag.
- **Action:** webhook, with the URL from Saldo, the parameter `doc_id` with the value `{{ doc_id }}`, and the header `X-Saldo-Token` with the value from Saldo.

A document gets the category whose tag or document type matches. A custom field works too, either a select or a text field: choose it under "Category by." It holds the name of the category, or what you entered for Paperless in the category. If the amount or the category is missing, it waits under "To review" and is completed when you fill it in on either side. A receipt you deleted in Saldo comes back when its document changes, unless you turned it into a purchase. To keep it out, take away the tag that triggers the workflow. The Saldo server must be able to reach Paperless.

### Connect WooCommerce

Settings, then Connections, then Add shop. Save it first, then create a webhook in WordPress under WooCommerce, Settings, Advanced, Webhooks: topic "Order updated," with the delivery URL and the secret from Saldo.

Orders count on the day they were paid, and refunds on the day they were made. Orders in a currency other than the euro wait under "To review" for the amount. WooCommerce doesn't send orders from before the connection by itself.

To get them, open the shop in Saldo and choose "Import past orders." You need a start date and a key with the permission "Read," which you create in WordPress under WooCommerce, Settings, Advanced, REST API. Saldo gets everything that was paid or refunded since that day and doesn't store the key, so you can delete it afterward. Nothing from this shop is added twice, no matter whether it came by webhook or import. Orders you imported as a table before are not recognized, though, so delete those first or choose a later day. The Saldo server must be able to reach the shop over HTTPS.

Sales that are not taxable in Germany, as can happen with customers abroad, also belong in line 13 of Anlage EÜR. Saldo can't tell which ones these are. Add an income category that goes to line 13 and choose it for these orders. The amount then appears in lines 12 and 13 but counts only once, and later refunds follow the order.

### Update and backup

- **Update:** get the new code and run `docker compose up -d --build`. With the published image, run `docker compose pull && docker compose up -d`. The database is migrated when the app starts.
- **Backup:** everything is in `saldo.db` in the `saldo` volume. Copy it while the container is stopped, or together with the `-wal` file next to it. The file also holds the API tokens and webhook secrets, so keep it safe.

## Every year

The Federal Ministry of Finance publishes new forms in the fall, and most lines move. Add the new year to `src/lib/domain/forms.ts`: every field keeps its number (Kennzahl) and gets its new line. Until then, Saldo uses the lines of the closest year and says so. The years 2025 and 2026 are in there.

Lines for the private forms, such as Anlage Vorsorgeaufwand, are not included. These amounts are only sorted by form.

## Develop

Requires Node.js 22.17 or later.

```sh
npm install
cp .env.example .env   # ORIGIN=http://localhost:5173
npm run dev
```

| Command | What it does |
|---|---|
| `npm run check` | Checks types. Run `npm run build` once before, which creates the texts |
| `npm test` | Tests depreciation, forms, imports, webhooks, and recurring payments |
| `npm run test:e2e` | Builds the app and tests it in a browser, with stand-ins for the sign-in provider and Paperless-ngx. Run `npx playwright install chromium` once before |
| `npm run demo` | Starts Saldo with sample data on http://localhost:3100, without any configuration. Its data is in `data/demo`, delete that folder to start over |
| `npm run db:generate` | Creates a migration after a change to `src/lib/server/db/schema.ts` |
| `npm run icons` | Draws the app icons again |

### Release

Set the version in `package.json`, then push a tag with the same number. That runs all tests, builds the image, checks that it starts, and publishes it:

```sh
git tag v0.4.0 && git push origin v0.4.0
```

### How it works

- **`src/lib/domain`** holds the logic that both sides share, without any dependency on the browser or the server: depreciation, the forms, the yearly report, and reading tables.
- **`src/lib/client`** loads everything once and calculates in the browser. After each change, and every minute, it asks the server again.
- **`src/lib/server`** stores the records in SQLite and receives the webhooks. What was deleted stays marked in the database, so nothing that is reported or imported again comes back.
- Every 30 seconds, the server books recurring payments that are due, in the time zone of each person.
- Amounts are always whole cents. Texts are in `messages/en.json` and `messages/de.json`.

## License

[MIT](LICENSE)
