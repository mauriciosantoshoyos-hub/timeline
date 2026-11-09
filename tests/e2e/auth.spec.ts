import { expect, test } from '@playwright/test';

const password = 'test-fixture-password-only';

test('protects pages, APIs, and uploads before login', async ({ page, request }) => {
	await page.goto('/');
	await expect(page).toHaveURL(/\/login/);
	await expect(page.locator('input[type="password"]')).toBeVisible();
	for (const path of ['/api/timelines', '/api/backups', '/uploads/private-fixture.txt']) {
		const response = await request.get(path);
		expect(response.status(), path).toBe(401);
		expect(response.headers()['cache-control']).toContain('no-store');
	}
});

test('logs in, persists a timeline across reload, rejects cross-origin changes, and logs out', async ({
	page
}) => {
	await page.goto('/login');
	await page.locator('input[type="password"]').fill('wrong-test-fixture');
	await page.locator('button[type="submit"]').click();
	await expect(page).toHaveURL(/\/login/);
	await page.locator('input[type="password"]').fill(password);
	await page.locator('button[type="submit"]').click();
	await expect(page).toHaveURL('http://127.0.0.1:4178/');
	await expect(
		page.getByRole('button', { name: 'New timeline', exact: true }).first()
	).toBeVisible();
	const session = (await page.context().cookies()).find((cookie) => cookie.httpOnly);
	expect(session).toMatchObject({ httpOnly: true, sameSite: 'Lax', secure: false });

	const response = await page.request.post('/api/timelines', {
		headers: { Origin: 'http://127.0.0.1:4178' },
		data: {
			name: 'Browser deployment fixture',
			start: { year: 1900, precision: 'year' },
			end: { year: 2100, precision: 'year' }
		}
	});
	expect(response.ok(), await response.text()).toBeTruthy();
	await page.reload();
	await expect(page.getByText('Browser deployment fixture', { exact: true }).first()).toBeVisible();
	const rejected = await page.request.post('/api/timelines', {
		headers: { Origin: 'https://untrusted.invalid' },
		data: { name: 'Must not save' }
	});
	expect(rejected.status()).toBe(403);

	await page.goto('/logout');
	await page.locator('button[type="submit"]').click();
	await expect(page).toHaveURL(/\/login/);
	expect((await page.request.get('/api/timelines')).status()).toBe(401);
	await page.goto('/');
	await expect(page).toHaveURL(/\/login/);
});
