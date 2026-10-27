<script lang="ts">
	import { formatDate, formatTimestamp } from '../domain/dateFormat';
	import type { Timeline } from '../domain/model';
	import type { TimelineInput } from '../domain/schemas';
	import type { BackupListItem } from '../services/backups';
	import type { EventSummary } from '../services/timelines';
	import { saveBlob } from './api';
	import type { AppState } from './appState.svelte';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import TimelineForm from './TimelineForm.svelte';

	let { app }: { app: AppState } = $props();

	const NEW_TIMELINE: TimelineInput = {
		name: '',
		start: { year: -999, precision: 'year' },
		end: { year: 2026, precision: 'year' }
	};

	let creating = $state(false);
	let editing = $state<Timeline | null>(null);
	type Shrink = { input: TimelineInput; events: readonly EventSummary[]; links: number };
	let shrink = $state<Shrink | null>(null);
	let deleting = $state<Timeline | null>(null);
	let backups = $state<BackupListItem[] | null>(null);
	let pdfSort = $state<'date' | 'title'>('date');
	let pdfDirection = $state<'asc' | 'desc'>('asc');
	let busy = $state(false);

	const create = async (input: TimelineInput) => {
		if (await app.createTimeline(input)) creating = false;
	};

	const saveEdit = async (input: TimelineInput, confirm = false) => {
		if (!editing) return;
		const id = editing.id;
		const result = await app.api.updateTimeline(id, input, confirm);
		if (!result.ok) return app.fail(result.error);
		if (result.value.status === 'confirm') {
			shrink = { input, events: result.value.eventsToDelete, links: result.value.linksRemoved };
			return;
		}
		shrink = null;
		editing = null;
		await app.refreshTimeline(id);
		app.fitAll();
	};

	const withBusy = async (task: () => Promise<void>) => {
		busy = true;
		try {
			await task();
		} finally {
			busy = false;
		}
	};

	const exportZip = () =>
		withBusy(async () => {
			if (!app.current) return;
			const result = await app.api.exportArchive(app.current.id);
			if (result.ok) saveBlob(result.value, fileName(app.current.name, 'zip'));
			else app.fail(result.error);
		});

	const exportPdf = () =>
		withBusy(async () => {
			if (!app.current) return;
			const result = await app.api.exportPdf(app.current.id, {
				sortKey: pdfSort,
				direction: pdfDirection,
				scope: app.filtering ? 'filtered' : 'all',
				query: app.state.query,
				tags: app.state.tags
			});
			if (result.ok) saveBlob(result.value, fileName(app.current.name, 'pdf'));
			else app.fail(result.error);
		});

	const importZip = (e: Event) =>
		withBusy(async () => {
			const input = e.currentTarget as HTMLInputElement;
			const file = input.files?.[0];
			input.value = '';
			if (!file) return;
			const result = await app.api.importArchive(file);
			if (!result.ok) return app.fail(result.error);
			await app.loadTimelines();
			await app.selectTimeline(result.value.id);
			app.state.notice = `Imported “${result.value.name}”.`;
		});

	const loadBackups = async () => {
		const result = await app.api.listBackups();
		if (result.ok) backups = result.value;
		else app.fail(result.error);
	};

	const backupNow = () =>
		withBusy(async () => {
			const result = await app.api.runBackups();
			if (!result.ok) return app.fail(result.error);
			app.state.notice = result.value.saved
				? `Backed up ${result.value.saved} timeline(s).`
				: 'Everything is already backed up.';
			await loadBackups();
		});

	const restore = (b: BackupListItem) =>
		withBusy(async () => {
			const result = await app.api.restoreBackup(b.fileName);
			if (!result.ok) return app.fail(result.error);
			await app.loadTimelines();
			await app.selectTimeline(result.value.id);
			app.state.notice = `Restored as “${result.value.name}”.`;
		});

	const fileName = (name: string, ext: string) =>
		`${name.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'timeline'}.${ext}`;
</script>

<nav class="left" aria-label="Timelines">
	<section>
		<h2>Timelines</h2>
		<ul class="list">
			{#each app.state.timelines as t (t.id)}
				<li class:current={t.id === app.state.currentId}>
					<button type="button" class="name" onclick={() => app.selectTimeline(t.id)}>
						<span>{t.name}</span>
						<small>{formatDate(t.start)} – {formatDate(t.end)}</small>
					</button>
					<button
						type="button"
						aria-label="Edit {t.name}"
						title="Edit"
						onclick={() => ((editing = t), (creating = false))}>✎</button
					>
					<button
						type="button"
						aria-label="Delete {t.name}"
						title="Delete"
						onclick={() => (deleting = t)}>✕</button
					>
				</li>
				{#if editing?.id === t.id}
					<li>
						<TimelineForm
							initial={{ name: t.name, start: t.start, end: t.end }}
							submitLabel="Save"
							onsubmit={(input) => saveEdit(input)}
							oncancel={() => (editing = null)}
						/>
					</li>
				{/if}
			{:else}
				<li class="none">No timelines yet.</li>
			{/each}
		</ul>
		{#if creating}
			<TimelineForm
				initial={NEW_TIMELINE}
				submitLabel="Create"
				onsubmit={create}
				oncancel={() => (creating = false)}
			/>
		{:else}
			<button type="button" onclick={() => ((creating = true), (editing = null))}
				>+ New timeline</button
			>
		{/if}
	</section>

	<section>
		<h2>Import / export</h2>
		<label class="file">
			Import .zip
			<input type="file" accept=".zip,application/zip" onchange={importZip} disabled={busy} />
		</label>
		{#if app.current}
			<button type="button" onclick={exportZip} disabled={busy}
				>Export “{app.current.name}” (.zip)</button
			>
			<div class="pdf">
				<select aria-label="PDF sort" bind:value={pdfSort}>
					<option value="date">By date</option>
					<option value="title">By title</option>
				</select>
				<select aria-label="PDF direction" bind:value={pdfDirection}>
					<option value="asc">Ascending</option>
					<option value="desc">Descending</option>
				</select>
				<button type="button" onclick={exportPdf} disabled={busy}
					>Export PDF{app.filtering ? ' (filtered)' : ''}</button
				>
			</div>
		{/if}
	</section>

	<section>
		<details ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && loadBackups()}>
			<summary><h2>Backups</h2></summary>
			<button type="button" onclick={backupNow} disabled={busy}>Back up now</button>
			<ul class="list backups">
				{#each backups ?? [] as b (b.fileName)}
					<li>
						<span
							>{b.timelineName ?? '(deleted timeline)'}<br /><small
								>{formatTimestamp(b.createdAt)}</small
							></span
						>
						<button type="button" onclick={() => restore(b)} disabled={busy}>Restore</button>
					</li>
				{:else}
					<li class="none">{backups ? 'No backups yet.' : 'Loading…'}</li>
				{/each}
			</ul>
		</details>
	</section>
</nav>

<ConfirmDialog
	open={shrink !== null}
	title="Shrink the timeline?"
	confirmLabel="Delete events and save"
	onconfirm={() => shrink && saveEdit(shrink.input, true)}
	oncancel={() => (shrink = null)}
>
	<p>{shrink?.events.length} event(s) fall outside the new range and will be deleted:</p>
	<ul class="shrink-list">
		{#each shrink?.events ?? [] as e (e.id)}<li>{e.title}</li>{/each}
	</ul>
	{#if shrink?.links}<p>
			{shrink.links} link(s) to them from other events will also be removed.
		</p>{/if}
</ConfirmDialog>

<ConfirmDialog
	open={deleting !== null}
	title="Delete “{deleting?.name}”?"
	onconfirm={() => {
		const id = deleting?.id;
		deleting = null;
		if (id) void app.deleteTimeline(id);
	}}
	oncancel={() => (deleting = null)}
>
	<p>The timeline and all of its events will be deleted. Existing backups are kept.</p>
</ConfirmDialog>

<style>
	.left {
		overflow-x: hidden;
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding: 12px;
		overflow-y: auto;
		height: 100%;
		box-sizing: border-box;
	}
	h2 {
		font-size: 0.8rem;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: #6b7280;
		margin: 0 0 6px;
		display: inline;
	}
	section {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 6px;
	}
	section > button,
	.pdf > * {
		max-width: 100%;
		white-space: normal;
		overflow-wrap: anywhere;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 2px;
	}
	.list li {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.list li.current {
		background: #eff6ff;
		border-radius: 6px;
	}
	.name {
		flex: 1;
		display: grid;
		text-align: left;
		background: none;
		border: 0;
		padding: 6px;
		cursor: pointer;
	}
	.name small,
	.backups small {
		color: #6b7280;
	}
	.backups li {
		justify-content: space-between;
		padding: 4px 0;
	}
	.pdf {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 4px;
	}
	.pdf button {
		grid-column: 1 / -1;
	}
	.file {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 2px;
		font-size: 0.85rem;
	}
	.none {
		color: #6b7280;
		font-size: 0.85rem;
	}
	.file input {
		max-width: 100%;
	}
	.shrink-list {
		max-height: 160px;
		overflow-y: auto;
	}
	summary {
		cursor: pointer;
	}
</style>
