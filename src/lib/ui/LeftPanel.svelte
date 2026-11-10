<script lang="ts">
	import { formatDate, formatTimestamp } from '../domain/dateFormat';
	import type { Timeline } from '../domain/model';
	import type { TimelineInput } from '../domain/schemas';
	import type { ImportedTimeline } from '../services/archives';
	import type { BackupListItem } from '../services/backups';
	import type { EventSummary } from '../services/timelines';
	import { saveBlob } from './api';
	import type { AppState } from './appState.svelte';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import Icon from './Icon.svelte';
	import TimelineForm from './TimelineForm.svelte';

	let { app }: { app: AppState } = $props();

	const NEW_TIMELINE: TimelineInput = {
		name: '',
		start: { year: -999, precision: 'year' },
		end: { year: 2026, precision: 'year' }
	};

	let editing = $state<Timeline | null>(null);
	type Shrink = { input: TimelineInput; events: readonly EventSummary[]; detached: number };
	let shrink = $state<Shrink | null>(null);
	let deleting = $state<Timeline | null>(null);
	let backups = $state<BackupListItem[] | null>(null);
	let pdfSort = $state<'date' | 'title'>('date');
	let pdfDirection = $state<'asc' | 'desc'>('asc');
	let busy = $state(false);
	let backupsOpen = $state(false);

	const toggleBackups = () => {
		backupsOpen = !backupsOpen;
		if (backupsOpen) void loadBackups();
	};

	const create = async (input: TimelineInput) => {
		if (await app.createTimeline(input)) app.state.creatingTimeline = false;
	};

	const saveEdit = async (input: TimelineInput, confirm = false) => {
		if (!editing) return;
		const id = editing.id;
		const result = await app.api.updateTimeline(id, input, confirm);
		if (!result.ok) return app.fail(result.error);
		if (result.value.status === 'confirm') {
			shrink = {
				input,
				events: result.value.eventsToDelete,
				detached: result.value.subEventsDetached
			};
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
			await app.selectTimeline(result.value.timeline.id);
			app.state.notice = importNotice(`Imported “${result.value.timeline.name}”.`, result.value);
		});

	/** Upgrading an older archive can drop event links; say so rather than lose them silently. */
	const importNotice = (done: string, imported: ImportedTimeline): string =>
		[done, ...imported.notes].join(' ');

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
			await app.selectTimeline(result.value.timeline.id);
			app.state.notice = importNotice(`Restored as “${result.value.timeline.name}”.`, result.value);
		});

	const fileName = (name: string, ext: string) =>
		`${name.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'timeline'}.${ext}`;
</script>

<nav class="left scroll" aria-label="Timelines">
	<section class="timelines">
		<div class="section-head">
			<h2 class="eyebrow">Timelines</h2>
			<span class="count">{app.state.timelines.length}</span>
		</div>
		<ul class="list">
			{#each app.state.timelines as t (t.id)}
				<li class="item" class:current={t.id === app.state.currentId}>
					<button
						type="button"
						class="name"
						aria-current={t.id === app.state.currentId ? 'true' : undefined}
						onclick={() => app.selectTimeline(t.id)}
					>
						<span class="t-name">{t.name}</span>
						<small>{formatDate(t.start)} – {formatDate(t.end)}</small>
					</button>
					<div class="item-actions">
						<button
							type="button"
							class="ghost icon sm"
							aria-label="Edit {t.name}"
							title="Edit"
							onclick={() => ((editing = t), (app.state.creatingTimeline = false))}
						>
							<Icon name="pencil" size="0.95em" />
						</button>
						<button
							type="button"
							class="ghost icon sm danger"
							aria-label="Delete {t.name}"
							title="Delete"
							onclick={() => (deleting = t)}
						>
							<Icon name="trash" size="0.95em" />
						</button>
					</div>
				</li>
				{#if editing?.id === t.id}
					<li class="form-item">
						<TimelineForm
							heading="Edit timeline"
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
		{#if app.state.creatingTimeline}
			<TimelineForm
				heading="New timeline"
				initial={NEW_TIMELINE}
				submitLabel="Create timeline"
				onsubmit={create}
				oncancel={() => (app.state.creatingTimeline = false)}
			/>
		{:else}
			<button
				type="button"
				class="new"
				onclick={() => ((app.state.creatingTimeline = true), (editing = null))}
			>
				<Icon name="plus" strokeWidth={2.2} /> New timeline
			</button>
		{/if}
	</section>

	<section class="data">
		<div class="section-head"><h2 class="eyebrow">Import &amp; export</h2></div>
		<label class="button file-button" class:disabled={busy}>
			<Icon name="upload" />
			<span>Import timeline (.zip)</span>
			<input
				class="sr-only"
				type="file"
				accept=".zip,application/zip"
				onchange={importZip}
				disabled={busy}
			/>
		</label>
		{#if app.current}
			<button type="button" class="action" onclick={exportZip} disabled={busy}>
				<Icon name="download" />
				<span class="action-text">Export as .zip</span>
			</button>
			<div class="pdf">
				<div class="pdf-head">
					<Icon name="file" />
					<span>PDF</span>
					{#if app.filtering}<span class="badge">filtered</span>{/if}
				</div>
				<div class="pdf-options">
					<select aria-label="PDF sort" bind:value={pdfSort}>
						<option value="date">By date</option>
						<option value="title">By title</option>
					</select>
					<select aria-label="PDF direction" bind:value={pdfDirection}>
						<option value="asc">{pdfSort === 'date' ? 'Oldest first' : 'A → Z'}</option>
						<option value="desc">{pdfSort === 'date' ? 'Newest first' : 'Z → A'}</option>
					</select>
				</div>
				<button type="button" onclick={exportPdf} disabled={busy}>
					Export PDF{app.filtering ? ' (filtered)' : ''}
				</button>
			</div>
		{/if}
	</section>

	<section class="backups-section">
		<button type="button" class="disclosure" aria-expanded={backupsOpen} onclick={toggleBackups}>
			<Icon name="history" />
			<span>Backups</span>
			<span class="chev" class:open={backupsOpen}><Icon name="chevronRight" size="0.9em" /></span>
		</button>
		{#if backupsOpen}
			<div class="backups-body">
				<button type="button" onclick={backupNow} disabled={busy}>Back up now</button>
				<ul class="list backups">
					{#each backups ?? [] as b (b.fileName)}
						<li>
							<span class="b-info">
								<span class="b-name">{b.timelineName ?? '(deleted timeline)'}</span>
								<small>{formatTimestamp(b.createdAt)}</small>
							</span>
							<button type="button" class="ghost restore" onclick={() => restore(b)} disabled={busy}
								>Restore</button
							>
						</li>
					{:else}
						<li class="none">{backups ? 'No backups yet.' : 'Loading…'}</li>
					{/each}
				</ul>
			</div>
		{/if}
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
	{#if shrink?.detached}<p>
			{shrink.detached} of their sub-event(s) stay and become top-level events.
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
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
		height: 100%;
		padding: 1rem 0.75rem 1.25rem;
		overflow-x: hidden;
		overflow-y: auto;
	}
	section {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.5rem;
	}
	.section-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0 0.5rem;
	}
	.count {
		font-size: 0.6875rem;
		font-weight: 650;
		color: var(--muted);
		background: var(--surface-2);
		border: 1px solid var(--line);
		border-radius: 999px;
		padding: 0 0.45rem;
		font-variant-numeric: tabular-nums;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.15rem;
	}
	.item {
		position: relative;
		display: flex;
		align-items: center;
		border-radius: var(--radius);
		transition: background 120ms var(--ease);
	}
	.item:hover {
		background: var(--surface-hover);
	}
	.item.current {
		background: var(--accent-soft);
	}
	.item.current::before {
		content: '';
		position: absolute;
		left: 0;
		top: 0.55rem;
		bottom: 0.55rem;
		width: 3px;
		border-radius: 0 3px 3px 0;
		background: var(--accent);
	}
	.name {
		flex: 1;
		min-width: 0;
		display: grid;
		justify-items: start;
		justify-content: stretch;
		gap: 0.1rem;
		height: auto;
		padding: 0.55rem 0.4rem 0.55rem 0.75rem;
		border: 0;
		background: none;
		box-shadow: none;
		text-align: left;
		white-space: normal;
	}
	.name:hover:not(:disabled) {
		background: none;
	}
	.t-name {
		font-weight: 600;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.current .t-name {
		color: var(--accent);
	}
	.name small {
		font-size: 0.75rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.item-actions {
		display: flex;
		gap: 0.1rem;
		padding-right: 0.3rem;
		opacity: 0;
		transition: opacity 120ms var(--ease);
	}
	.item:hover .item-actions,
	.item:focus-within .item-actions,
	.item.current .item-actions {
		opacity: 1;
	}
	.form-item {
		margin: 0.25rem 0 0.5rem;
	}
	.new {
		justify-content: flex-start;
		background: transparent;
		border-style: dashed;
		box-shadow: none;
		color: var(--ink-2);
		margin-top: 0.25rem;
	}
	.new:hover:not(:disabled) {
		color: var(--accent);
		border-color: var(--accent-line);
		background: var(--accent-soft);
	}
	.none {
		color: var(--muted);
		font-size: 0.8125rem;
		padding: 0.25rem 0.5rem;
	}

	.data {
		padding-top: 1.25rem;
		border-top: 1px solid var(--line);
	}
	.file-button,
	.action {
		justify-content: flex-start;
		cursor: pointer;
	}
	.file-button.disabled {
		opacity: 0.45;
		pointer-events: none;
	}
	.file-button:focus-within {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.action-text {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.pdf {
		display: grid;
		gap: 0.5rem;
		padding: 0.65rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface-2);
	}
	.pdf-head {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-weight: 600;
	}
	.badge {
		margin-left: auto;
		font-size: 0.6875rem;
		font-weight: 650;
		color: var(--accent);
		background: var(--accent-soft);
		border: 1px solid var(--accent-line);
		border-radius: 999px;
		padding: 0 0.45rem;
	}
	.pdf-options {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 0.4rem;
	}
	.pdf-options select {
		width: 100%;
		font-size: 0.8125rem;
		padding-left: 0.5rem;
		padding-right: 1.6rem;
		background-position: right 0.4rem center;
	}

	.backups-section {
		padding-top: 1.25rem;
		border-top: 1px solid var(--line);
	}
	.disclosure {
		justify-content: flex-start;
		background: transparent;
		border-color: transparent;
		box-shadow: none;
		padding: 0 0.5rem;
		color: var(--ink-2);
	}
	.chev {
		margin-left: auto;
		display: inline-flex;
		transition: transform 150ms var(--ease);
	}
	.chev.open {
		transform: rotate(90deg);
	}
	.backups-body {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.5rem;
	}
	.backups li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.4rem 0.5rem;
		border-radius: var(--radius-sm);
	}
	.backups li:hover {
		background: var(--surface-hover);
	}
	.b-info {
		display: grid;
		min-width: 0;
	}
	.b-name {
		font-weight: 550;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.b-info small {
		font-size: 0.75rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.restore {
		height: 1.75rem;
		padding: 0 0.5rem;
		font-size: 0.8125rem;
		color: var(--accent);
	}
	.shrink-list {
		max-height: 10rem;
		overflow-y: auto;
		margin: 0.25rem 0 0.75rem;
		padding: 0.5rem 0.5rem 0.5rem 1.6rem;
		background: var(--surface-2);
		border-radius: var(--radius);
	}
</style>
