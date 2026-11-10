import { expect, test, type Page } from '@playwright/test';

// One sign-in for the whole file: sign-in attempts are rate limited per client.
test.describe.configure({ mode: 'serial' });
let page: Page;

test.beforeAll(async ({ browser }) => {
	page = await browser.newPage();
	await login(page);
});

test.afterAll(async () => {
	await page.close();
});

const ORIGIN = 'http://127.0.0.1:4178';
const password = 'test-fixture-password-only';
const STYLE = { font: 'sans', textColor: '#1f2937', fillColor: '#3b82f6', shape: 'circle' };
const y1950 = { year: 1950, precision: 'year' };

type SavedEvent = {
	id: string;
	title: string;
	start: unknown;
	end: unknown;
	attributes: { type: string; value: string }[];
};

const login = async (page: Page) => {
	await page.goto('/login');
	await page.locator('input[type="password"]').fill(password);
	await page.locator('button[type="submit"]').click();
	await expect(page).toHaveURL(`${ORIGIN}/`);
};

const createTimelineWithParent = async (page: Page, name: string, title = 'Parent') => {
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
			title,
			start: y1950,
			end: { year: 1955, precision: 'year' },
			summary: '',
			description: '',
			tags: [],
			style: STYLE,
			attributes: []
		}
	});
	expect(event.ok(), await event.text()).toBeTruthy();
	return { timelineId: id, parentId: ((await event.json()) as { id: string }).id };
};

const savedEvents = async (page: Page, timelineId: string) =>
	(await (await page.request.get(`/api/timelines/${timelineId}/events`)).json()) as SavedEvent[];

/** The drawn shape of an event; the marker's centre is its stem, which takes no clicks. */
const markerOf = (page: Page, title: string) =>
	page.getByRole('button', { name: title, exact: true }).locator('.mark');

const openTimeline = async (page: Page, name: string) => {
	await page.reload();
	await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
};

test('creates a sub-event from its parent and blocks deleting the parent', async () => {
	const { timelineId, parentId } = await createTimelineWithParent(page, 'Hierarchy fixture');
	await openTimeline(page, 'Hierarchy fixture');
	await markerOf(page, 'Parent').click();
	await expect(page.getByTestId('event-duration')).toHaveText(/6 years/);

	await page.getByRole('button', { name: 'Create Sub-Event' }).click();
	await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('New event');
	await expect.poll(async () => (await savedEvents(page, timelineId)).length).toBe(2);
	const sub = (await savedEvents(page, timelineId)).find((e) => e.id !== parentId)!;
	expect(sub).toMatchObject({
		start: y1950,
		end: y1950,
		attributes: [{ type: 'parent_event', value: parentId }]
	});
	await expect(page.getByTestId('sub-event-link')).toHaveCount(1);

	await markerOf(page, 'Parent').click();
	await page.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(page.getByRole('alert')).toContainText(
		'Delete them or give them a different Parent Event first.'
	);
	expect(await savedEvents(page, timelineId)).toHaveLength(2);
});

test('dragging an event does not move it; its dates do', async () => {
	const { timelineId } = await createTimelineWithParent(page, 'Drag fixture');
	await openTimeline(page, 'Drag fixture');
	const box = (await markerOf(page, 'Parent').boundingBox())!;
	await page.mouse.move(box.x + 4, box.y + box.height / 2);
	await page.mouse.down();
	await page.mouse.move(box.x + 250, box.y + box.height / 2, { steps: 10 });
	await page.mouse.up();
	await page.waitForTimeout(300);
	const [event] = await savedEvents(page, timelineId);
	expect([event.start, event.end]).toEqual([y1950, { year: 1955, precision: 'year' }]);
	await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('Parent');
});

test('remembers collapsed panel sections across events and reloads', async () => {
	await createTimelineWithParent(page, 'Sections fixture');
	await openTimeline(page, 'Sections fixture');
	await markerOf(page, 'Parent').click();
	const details = page.getByRole('button', { name: 'Details' });
	await expect(details).toHaveAttribute('aria-expanded', 'true');
	await details.click();
	await expect(details).toHaveAttribute('aria-expanded', 'false');
	await expect(page.getByPlaceholder('One line, shown on hover')).toHaveCount(0);

	await openTimeline(page, 'Sections fixture');
	await markerOf(page, 'Parent').click();
	await expect(page.getByRole('button', { name: 'Details' })).toHaveAttribute(
		'aria-expanded',
		'false'
	);
	await page.getByRole('button', { name: 'Details' }).click();
	await expect(page.getByPlaceholder('One line, shown on hover')).toBeVisible();
});

test('keeps every field when edits are saved faster than the server responds', async () => {
	const { timelineId, parentId: eventId } = await createTimelineWithParent(
		page,
		'Rapid edit fixture',
		'Original title'
	);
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
	await page.unrouteAll();
	const response = await page.request.get(`/api/timelines/${timelineId}/events`);
	const [saved] = (await response.json()) as { title: string; summary: string }[];
	expect({ title: saved.title, summary: saved.summary }).toEqual({
		title: 'Edited title',
		summary: 'Edited summary'
	});
});
