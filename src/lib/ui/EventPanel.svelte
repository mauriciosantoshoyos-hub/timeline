<script lang="ts">
	import type { DurationUnit } from '../domain/dates';
	import {
		DEFAULT_STYLE,
		SHAPES,
		type Attribute,
		type Shape,
		type TimelineEvent
	} from '../domain/model';
	import type { AppState } from './appState.svelte';
	import AttributeEditor from './AttributeEditor.svelte';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import DateInput from './DateInput.svelte';
	import { formatDate, formatDuration } from '../domain/dateFormat';
	import { EVENT_FONTS, FONT_LABELS, SWATCHES, labelColor } from './fonts';
	import Icon from './Icon.svelte';
	import Markdown from './Markdown.svelte';

	type Props = { app: AppState; event: TimelineEvent; newId: () => string };
	let { app, event, newId }: Props = $props();

	const SHAPE_LABELS: Record<Shape, string> = {
		circle: 'Circle',
		square: 'Square',
		diamond: 'Diamond',
		bar: 'Bar'
	};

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

	const removeTag = (tag: string) => save({ tags: event.tags.filter((t) => t !== tag) });

	const addTags = (input: HTMLInputElement) => {
		const added = parseTags(input.value).filter((t) => !event.tags.includes(t));
		input.value = '';
		if (added.length) void save({ tags: [...event.tags, ...added] });
	};

	const onTagKey = (e: KeyboardEvent) => {
		const input = e.currentTarget as HTMLInputElement;
		if (e.key === 'Enter' || e.key === ',') {
			e.preventDefault();
			addTags(input);
		} else if (e.key === 'Backspace' && input.value === '' && event.tags.length) {
			removeTag(event.tags[event.tags.length - 1]);
		}
	};

	const onEnter = (e: KeyboardEvent) => {
		if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
	};
</script>

<aside class="panel" aria-label="Event details">
	<header class="head">
		<div class="head-meta">
			<span class="swatch" style:background={event.style.fillColor}></span>
			<span class="eyebrow">Event</span>
		</div>
		<button
			type="button"
			class="ghost icon sm"
			aria-label="Close panel"
			title="Close (Esc)"
			onclick={() => (app.state.selectedId = null)}
		>
			<Icon name="x" />
		</button>
	</header>

	<div class="body scroll">
		{#key `${event.id}:${revision}`}
			<div class="title-block">
				<label class="sr-only" for="event-title">Title</label>
				<textarea
					id="event-title"
					class="title"
					name="title"
					rows="1"
					value={event.title}
					onkeydown={(e) => {
						if (e.key !== 'Enter') return;
						e.preventDefault();
						e.currentTarget.blur();
					}}
					onchange={(e) => save({ title: textValue(e).replace(/\s*\n\s*/g, ' ') })}></textarea>
				<p class="when">
					<Icon name="calendar" size="0.95em" />
					{formatDate(event.date)}{event.duration?.amount
						? ` · ${formatDuration(event.duration)}`
						: ''}
				</p>
			</div>

			<section>
				<h3 class="eyebrow">When</h3>
				<div class="field">
					<span class="label">Date</span>
					<DateInput label="Event date" value={event.date} onchange={(date) => save({ date })} />
				</div>
				<div class="field">
					<span class="label">Duration</span>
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
							onchange={(e) =>
								saveDuration(event.duration?.amount ?? 0, textValue(e) as DurationUnit)}
						>
							<option value="days">days</option>
							<option value="months">months</option>
							<option value="years">years</option>
						</select>
						<span class="hint">{event.duration?.amount ? '' : 'A single point in time'}</span>
					</div>
				</div>
			</section>

			<section>
				<h3 class="eyebrow">Details</h3>
				<label class="field">
					<span class="label">Summary</span>
					<input
						name="summary"
						placeholder="One line, shown on hover"
						value={event.summary}
						onkeydown={onEnter}
						onchange={(e) => save({ summary: textValue(e) })}
					/>
				</label>
				<div class="field">
					<div class="label-row">
						<span class="label">Description</span>
						{#if event.description}
							<button
								type="button"
								class="link small"
								onclick={() => (editingDescription = !editingDescription)}
							>
								{#if editingDescription}Preview{:else}<Icon name="pencil" size="0.85em" /> Edit{/if}
							</button>
						{/if}
					</div>
					{#if editingDescription || !event.description}
						<textarea
							aria-label="Description (markdown)"
							rows="6"
							placeholder="Write notes. Markdown supported: **bold**, _italic_, lists, links…"
							value={event.description}
							onchange={(e) => save({ description: textValue(e) })}></textarea>
					{:else}
						<div
							class="prose-box"
							role="button"
							tabindex="0"
							title="Double-click to edit"
							ondblclick={() => (editingDescription = true)}
							onkeydown={(e) => e.key === 'Enter' && (editingDescription = true)}
						>
							<Markdown source={event.description} />
						</div>
					{/if}
				</div>
				<div class="field">
					<label class="label" for="event-tags">Tags</label>
					<div class="tags-box">
						{#each event.tags as tag (tag)}
							<span class="tag">
								{tag}
								<button type="button" aria-label="Remove tag {tag}" onclick={() => removeTag(tag)}>
									<Icon name="x" size="0.75em" strokeWidth={2.4} />
								</button>
							</span>
						{/each}
						<input
							id="event-tags"
							name="tags"
							placeholder={event.tags.length ? 'Add tag…' : 'Add tags, separated by commas'}
							onkeydown={onTagKey}
							onblur={(e) => addTags(e.currentTarget)}
						/>
					</div>
				</div>
			</section>

			<section>
				<h3 class="eyebrow">Appearance</h3>
				<div class="field">
					<span class="label">Marker</span>
					<div class="shapes" role="radiogroup" aria-label="Shape">
						{#each SHAPES as shape (shape)}
							<button
								type="button"
								role="radio"
								aria-checked={event.style.shape === shape}
								aria-label={SHAPE_LABELS[shape]}
								title={SHAPE_LABELS[shape]}
								class:on={event.style.shape === shape}
								onclick={() => save({ style: { ...event.style, shape } })}
							>
								<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
									{#if shape === 'circle'}<circle cx="10" cy="10" r="6" />
									{:else if shape === 'square'}<rect x="4" y="4" width="12" height="12" rx="2" />
									{:else if shape === 'diamond'}<path d="M10 2.5 17.5 10 10 17.5 2.5 10z" />
									{:else}<rect x="8" y="2" width="4" height="16" rx="2" />{/if}
								</svg>
							</button>
						{/each}
					</div>
				</div>
				<div class="field">
					<span class="label">Colour</span>
					<div class="swatches">
						{#each SWATCHES as color (color)}
							<button
								type="button"
								class="sw"
								class:on={event.style.fillColor.toLowerCase() === color}
								style:--c={color}
								aria-label="Colour {color}"
								onclick={() => save({ style: { ...event.style, fillColor: color } })}
							></button>
						{/each}
						<label class="sw custom" title="Custom fill colour" style:--c={event.style.fillColor}>
							<span class="sr-only">Fill color</span>
							<input
								type="color"
								value={event.style.fillColor}
								onchange={(e) => save({ style: { ...event.style, fillColor: textValue(e) } })}
							/>
						</label>
					</div>
				</div>
				<div class="two">
					<label class="field">
						<span class="label">Label font</span>
						<select
							value={event.style.font}
							onchange={(e) => save({ style: { ...event.style, font: textValue(e) } })}
						>
							{#each EVENT_FONTS as font (font)}<option value={font}
									>{FONT_LABELS[font] ?? font}</option
								>{/each}
						</select>
					</label>
					<label class="field">
						<span class="label">Label colour</span>
						<span class="color-field" style:--tc={labelColor(event.style.textColor)}>
							<input
								type="color"
								aria-label="Text color"
								value={event.style.textColor}
								onchange={(e) => save({ style: { ...event.style, textColor: textValue(e) } })}
							/>
							<span class="hint"
								>{event.style.textColor === DEFAULT_STYLE.textColor
									? 'Automatic'
									: event.style.textColor}</span
							>
						</span>
					</label>
				</div>
			</section>

			<section>
				<h3 class="eyebrow">Attributes</h3>
				<AttributeEditor
					attributes={event.attributes}
					{otherEvents}
					{newId}
					{upload}
					onchange={(attributes: Attribute[]) => save({ attributes })}
					onopen={(id) => app.openEvent(id)}
				/>
			</section>
		{/key}
	</div>

	<footer>
		<button type="button" onclick={() => app.duplicateEvent(event.id)}>
			<Icon name="copy" /> Duplicate
		</button>
		<button type="button" class="danger" onclick={askDelete}>
			<Icon name="trash" /> Delete
		</button>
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
	.panel {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr) auto;
		height: 100%;
		min-width: 0;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.6rem 0.75rem 0.6rem 1.1rem;
		border-bottom: 1px solid var(--line);
	}
	.head-meta {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.swatch {
		width: 0.65rem;
		height: 0.65rem;
		border-radius: 50%;
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 0%, var(--surface-2));
	}
	.body {
		overflow-y: auto;
		overflow-x: hidden;
		padding: 1rem 1.1rem 1.5rem;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-content: start;
		gap: 1.4rem;
	}
	.title-block {
		display: grid;
		gap: 0.3rem;
	}
	.title {
		font-family: var(--font-display);
		font-size: 1.5rem;
		font-weight: 600;
		letter-spacing: -0.015em;
		line-height: 1.2;
		height: auto;
		padding: 0.15rem 0.35rem;
		margin: 0 -0.35rem;
		border-color: transparent;
		background: transparent;
		resize: none;
		field-sizing: content;
		overflow: hidden;
	}
	.title:hover:not(:focus) {
		border-color: var(--line);
	}
	.title:focus {
		background: var(--surface);
	}
	.when {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		margin: 0;
		font-size: 0.8125rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	section {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.75rem;
	}
	section + section {
		padding-top: 1.25rem;
		border-top: 1px solid var(--line);
	}
	.field {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.3rem;
	}
	.label {
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--ink-2);
	}
	.label-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.small {
		font-size: 0.75rem;
		gap: 0.25rem;
	}
	.field > input,
	.field > select,
	.field > textarea {
		width: 100%;
	}
	.inline {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.inline input {
		width: 5rem;
	}
	.inline select {
		width: 6.5rem;
	}
	.hint {
		font-size: 0.75rem;
		color: var(--faint);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.prose-box {
		padding: 0.6rem 0.75rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface-2);
		cursor: text;
	}
	.tags-box {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem;
		min-height: var(--control-h);
		padding: 0.25rem 0.3rem;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius);
		background: var(--surface);
		cursor: text;
	}
	.tags-box:focus-within {
		border-color: var(--accent);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent);
	}
	.tags-box input {
		flex: 1 1 6rem;
		height: 1.6rem;
		border: 0 !important;
		box-shadow: none !important;
		background: transparent;
		padding: 0 0.3rem;
	}
	.tag {
		display: inline-flex;
		align-items: center;
		gap: 0.15rem;
		height: 1.5rem;
		padding: 0 0.2rem 0 0.55rem;
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--accent);
		font-size: 0.8125rem;
		font-weight: 600;
	}
	.tag button {
		width: 1.15rem;
		height: 1.15rem;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: transparent;
		box-shadow: none;
		color: inherit;
	}
	.tag button:hover:not(:disabled) {
		background: color-mix(in srgb, var(--accent) 18%, transparent);
	}

	.shapes {
		display: inline-flex;
		gap: 0.2rem;
		padding: 0.2rem;
		width: fit-content;
		background: var(--surface-2);
		border: 1px solid var(--line);
		border-radius: var(--radius);
	}
	.shapes button {
		width: 2.2rem;
		height: 1.9rem;
		padding: 0;
		border: 0;
		box-shadow: none;
		background: transparent;
		color: var(--muted);
		border-radius: calc(var(--radius) - 0.15rem);
	}
	.shapes button svg {
		fill: currentColor;
	}
	.shapes button.on {
		background: var(--surface);
		color: var(--ink);
		box-shadow: var(--shadow-sm);
		outline: 1px solid var(--line);
	}
	.shapes button.on svg {
		fill: var(--accent);
	}
	.swatches {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.sw {
		position: relative;
		width: 1.6rem;
		height: 1.6rem;
		padding: 0;
		border-radius: 50%;
		border: 0;
		background: var(--c);
		box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.12);
		cursor: pointer;
	}
	.sw:hover:not(:disabled) {
		background: var(--c);
		transform: scale(1.08);
	}
	.sw.on {
		box-shadow:
			0 0 0 2px var(--surface),
			0 0 0 4px var(--c);
	}
	.sw.custom {
		background: conic-gradient(
			#e0603a,
			#e5b033,
			#69b04a,
			#3aa6a0,
			#4a7fd0,
			#8a62d0,
			#d0508f,
			#e0603a
		);
		display: grid;
		place-items: center;
	}
	.sw.custom::after {
		content: '';
		width: 0.7rem;
		height: 0.7rem;
		border-radius: 50%;
		background: var(--c);
		box-shadow: 0 0 0 2px var(--surface);
	}
	.sw.custom input,
	.color-field input {
		position: absolute;
		inset: 0;
		opacity: 0;
		width: 100%;
		height: 100%;
		cursor: pointer;
	}
	.two {
		display: grid;
		grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
		gap: 0.6rem;
	}
	.color-field {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		height: var(--control-h);
		padding: 0 0.6rem;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius);
		background: var(--surface);
	}
	.color-field::before {
		content: '';
		width: 1rem;
		height: 1rem;
		flex: none;
		border-radius: 0.25rem;
		background: var(--tc);
		box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.15);
	}

	footer {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.75rem 1.1rem;
		border-top: 1px solid var(--line);
		background: var(--surface);
	}
</style>
