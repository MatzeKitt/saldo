// Draws the PNG icons from one shape. Run again after changing the logo: node scripts/icons.mjs
import { chromium } from '@playwright/test';

const logo = (size, box, fg, cut) =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="${box}" height="${box}" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="5" fill="${fg}"/><path d="M6.5 10h11M6.5 14H13" fill="none" stroke="${cut}" stroke-width="1.8" stroke-linecap="round"/></svg>`;

const icons = [
	{ file: 'icon-192', size: 192, scale: 0.66, radius: 0.22 },
	{ file: 'icon-512', size: 512, scale: 0.66, radius: 0.22 },
	{ file: 'maskable-512', size: 512, scale: 0.56, radius: 0 },
	{ file: 'apple-touch-icon', size: 180, scale: 0.64, radius: 0 }
];

// The light set is not used by the app
const themes = [
	{ suffix: '', background: '#0a0a0a', color: '#ffffff' },
	{ suffix: '-light', background: '#ffffff', color: '#0a0a0a' }
];

const browser = await chromium.launch();
const page = await browser.newPage();
const shoot = async (file, size, html) => {
	await page.setViewportSize({ width: size, height: size });
	await page.setContent(`<body style="margin:0;background:transparent">${html}</body>`);
	await page.screenshot({ path: `static/icons/${file}.png`, omitBackground: true });
};
for (const { suffix, background, color } of themes) {
	for (const { file, size, scale, radius } of icons) {
		await shoot(file + suffix, size, `<div style="width:${size}px;height:${size}px;display:grid;place-items:center;background:${background};border-radius:${size * radius}px">${logo(size, size * scale, color, background)}</div>`);
	}
}
await browser.close();
