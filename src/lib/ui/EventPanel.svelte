<script lang="ts">
	import type { DurationUnit } from '../domain/dates';
	import { SHAPES, type Attribute, type Shape, type TimelineEvent } from '../domain/model';
	import type { AppState } from './appState.svelte';
	import AttributeEditor from './AttributeEditor.svelte';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import DateInput from './DateInput.svelte';
	import Markdown from './Markdown.svelte';

	type Props = { app: AppState; event: TimelineEvent; newId: () => string };
	let { app, event, newId }: Props = $props();

	const FONTS = ['sans-serif', 'serif', 'monospace', 'Georgia', 'Arial', 'Courier New'];

	// Bumped after a rejected save so inputs re-render with the stored values.
	let revision = $state(0);
	let editingDescription = $state(false);
	let confirmDelete = $state<{ linksRemoved: number } | null>(null);

	const otherEvents = $derived(app.state.events.filter((e) => e.id !== event.id));

	const save = async (patch: Partial<TimelineEvent>) => {
		if (!(await app.saveEvent({ ...event, ...patch }))) revision += 1;
	};

	const textValue = (e: Event): string => (e.currentTarget as HTMLInputElement).value;

	const parseTags = (text: string): string[] =>
		text
			.split(',')
			.map((t) => t.trim())
			.filter(Boolean);

	const saveDuration = (amount: number, unit: DurationUnit) =>
		save({ duration: amount > 0 ? { amount: Math.round(amount), unit } : null });

	const upload = async (file: File): Promise<string | null> => {
		const result = await app.api.upload(file);
		if (result.ok) return result.value.ref;
		app.fail(result.error);
		return null;
	};

	const askDelete = async () => {
		const preview = await app.api.deletePreview(event.id);
		if (preview.ok) confirmDelete = preview.value;
		else app.fail(preview.error);
	};

	const onEnter = (e: KeyboardEvent) => {
		if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
	};
</script>

<aside class="panel" aria-label="Event details">
	<header>
		<h2>Event</h2>
		<button type="button" aria-label="Close panel" onclick={() => (app.state.selectedId = null)}
			>✕</button
		>
	</header>
	{#key `${event.id}:${revision}`}
		<label>
			Title
			<input
				name="title"
				value={event.title}
				onkeydown={onEnter}
				onchange={(e) => save({ title: textValue(e) })}
			/>
		</label>
		<div class="field">
			<span>Date</span>
			<DateInput label="Event date" value={event.date} onchange={(date) => save({ date })} />
		</div>
		<div class="field">
			<span>Duration</span>
			<div class="inline">
				<input
					aria-label="Duration amount"
					type="number"
					min="0"
					value={event.duration?.amount ?? 0}
					onkeydown={onEnter}
					onchange={(e) => saveDuration(Number(textValue(e)), event.duration?.unit ?? 'years')}
				/>
				<select
					aria-label="Duration unit"
					value={event.duration?.unit ?? 'years'}
					onchange={(e) => saveDuration(event.duration?.amount ?? 0, textValue(e) as DurationUnit)}
				>
					<option value="days">days</option>
					<option value="months">months</option>
					<option value="years">years</option>
				</select>
			</div>
		</div>
		<label>
			Summary
			<input
				name="summary"
				value={event.summary}
				onkeydown={onEnter}
				onchange={(e) => save({ summary: textValue(e) })}
			/>
		</label>
		<div class="field">
			<span>
				Description
				<button
					type="button"
					class="small"
					onclick={() => (editingDescription = !editingDescription)}
				>
					{editingDescription ? 'Preview' : 'Edit'}
				</button>
			</span>
			{#if editingDescription || !event.description}
				<textarea
					aria-label="Description (markdown)"
					rows="6"
					value={event.description}
					onchange={(e) => save({ description: textValue(e) })}></textarea>
			{:else}
				<Markdown source={event.description} />
			{/if}
		</div>
		<label>
			Tags <small>(comma separated)</small>
			<input
				name="tags"
				value={event.tags.join(', ')}
				onkeydown={onEnter}
				onchange={(e) => save({ tags: parseTags(textValue(e)) })}
			/>
		</label>
		<fieldset class="style">
			<legend>Style</legend>
			<label>
				Font
				<select
					value={event.style.font}
					onchange={(e) => save({ style: { ...event.style, font: textValue(e) } })}
				>
					{#each FONTS as font (font)}<option value={font}>{font}</option>{/each}
				</select>
			</label>
			<label>
				Shape
				<select
					value={event.style.shape}
					onchange={(e) => save({ style: { ...event.style, shape: textValue(e) as Shape } })}
				>
					{#each SHAPES as shape (shape)}<option value={shape}>{shape}</option>{/each}
				</select>
			</label>
			<label>
				Text color
				<input
					type="color"
					value={event.style.textColor}
					onchange={(e) => save({ style: { ...event.style, textColor: textValue(e) } })}
				/>
			</label>
			<label>
				Fill color
				<input
					type="color"
					value={event.style.fillColor}
					onchange={(e) => save({ style: { ...event.style, fillColor: textValue(e) } })}
				/>
			</label>
		</fieldset>
		<div class="field">
			<span>Attributes</span>
			<AttributeEditor
				attributes={event.attributes}
				{otherEvents}
				{newId}
				{upload}
				onchange={(attributes: Attribute[]) => save({ attributes })}
				onopen={(id) => app.openEvent(id)}
			/>
		</div>
	{/key}
	<footer>
		<button type="button" onclick={() => app.duplicateEvent(event.id)}>Duplicate</button>
		<button type="button" class="danger" onclick={askDelete}>Delete</button>
	</footer>
	<ConfirmDialog
		open={confirmDelete !== null}
		title="Delete “{event.title}”?"
		onconfirm={() => {
			confirmDelete = null;
			void app.deleteEvent(event.id);
		}}
		oncancel={() => (confirmDelete = null)}
	>
		<p>This cannot be undone.</p>
		{#if confirmDelete?.linksRemoved}
			<p>
				{confirmDelete.linksRemoved} link{confirmDelete.linksRemoved === 1 ? '' : 's'} from other events
				will be removed.
			</p>
		{/if}
	</ConfirmDialog>
</aside>

<style>
	.panel :global(select),
	.panel :global(input:not([type='checkbox'], [type='color'])),
	.panel :global(textarea) {
		max-width: 100%;
		box-sizing: border-box;
	}
	.panel {
		overflow-x: hidden;
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px;
		overflow-y: auto;
		height: 100%;
		box-sizing: border-box;
	}
	header,
	footer {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
	}
	h2 {
		margin: 0;
		font-size: 1rem;
	}
	label,
	.field {
		display: grid;
		gap: 4px;
		font-size: 0.85rem;
		color: #374151;
	}
	.inline {
		display: flex;
		gap: 4px;
	}
	.inline input {
		width: 6em;
	}
	.style {
		min-width: 0;
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 6px;
		border: 1px solid #e5e7eb;
		border-radius: 6px;
	}
	.small {
		font-size: 0.75rem;
		padding: 0 6px;
		margin-left: 6px;
	}
</style>
