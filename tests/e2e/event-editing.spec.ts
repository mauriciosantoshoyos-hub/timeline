import { expect, test, type Page } from '@playwright/test';

const ORIGIN = 'http://127.0.0.1:4178';
const password = 'test-fixture-password-only';

const login = async (page: Page) => {
	await page.goto('/login');
	await page.locator('input[type="password"]').fill(password);
	await page.locator('button[type="submit"]').click();
	await expect(page).toHaveURL(`${ORIGIN}/`);
};

const createTimelineWithEvent = async (page: Page, name: string) => {
	const timeline = await page.request.post('/api/timelines', {
		headers: { Origin: ORIGIN },
		data: {
			name,
			start: { year: 1900, precision: 'year' },
			end: { year: 2000, precision: 'year' }
		}
	});
	expect(timeline.ok(), await timeline.text()).toBeTruthy();
	const { id } = (await timeline.json()) as { id: string };
	const event = await page.request.post(`/api/timelines/${id}/events`, {
		headers: { Origin: ORIGIN },
		data: {
			title: 'Original title',
			date: { year: 1950, precision: 'year' },
			duration: null,
			summary: '',
			description: '',
			tags: [],
			style: { font: 'sans', textColor: '#1f2937', fillColor: '#3b82f6', shape: 'circle' },
			attributes: []
		}
	});
	expect(event.ok(), await event.text()).toBeTruthy();
	return { timelineId: id, eventId: ((await event.json()) as { id: string }).id };
};

test('keeps every field when edits are saved faster than the server responds', async ({ page }) => {
	await login(page);
	const { timelineId, eventId } = await createTimelineWithEvent(page, 'Rapid edit fixture');
	let delayedFirstSave = false;
	await page.route(`**/api/events/${eventId}`, async (route) => {
		if (route.request().method() === 'PUT' && !delayedFirstSave) {
			delayedFirstSave = true;
			await new Promise((resolve) => setTimeout(resolve, 400));
		}
		await route.continue();
	});

	await page.reload();
	await page.getByRole('button', { name: /^Rapid edit fixture/ }).click();
	await page.getByRole('button', { name: 'Original title' }).focus();
	await page.keyboard.press('Enter');
	await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Edited title');
	await page.getByRole('textbox', { name: 'Title', exact: true }).press('Tab');
	await page.getByPlaceholder('One line, shown on hover').fill('Edited summary');
	await page.getByPlaceholder('One line, shown on hover').press('Tab');

	await expect
		.poll(async () => {
			const response = await page.request.get(`/api/timelines/${timelineId}/events`);
			const [event] = (await response.json()) as { title: string; summary: string }[];
			return { title: event.title, summary: event.summary };
		})
		.toEqual({ title: 'Edited title', summary: 'Edited summary' });
	await page.waitForTimeout(600);
	const response = await page.request.get(`/api/timelines/${timelineId}/events`);
	const [saved] = (await response.json()) as { title: string; summary: string }[];
	expect({ title: saved.title, summary: saved.summary }).toEqual({
		title: 'Edited title',
		summary: 'Edited summary'
	});
});
