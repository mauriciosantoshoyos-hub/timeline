<script lang="ts">
	import { untrack } from 'svelte';
	import {
		ATTRIBUTE_TYPES,
		isUploadRef,
		uploadName,
		type Attribute,
		type AttributeType,
		type TimelineEvent
	} from '../domain/model';
	import Icon from './Icon.svelte';

	type Props = {
		attributes: readonly Attribute[];
		/** Events that can be this event's Parent Event without breaking the sub-event rules. */
		parentCandidates: readonly TimelineEvent[];
		newId: () => string;
		upload: (file: File) => Promise<string | null>;
		onchange: (attributes: Attribute[]) => void;
		onopen: (eventId: string) => void;
	};
	let { attributes, parentCandidates, newId, upload, onchange, onopen }: Props = $props();

	// Local draft so an unfinished Parent Event (none chosen yet) stays on screen without being saved.
	let draft = $state<Attribute[]>(untrack(() => [...attributes]));

	const isComplete = (a: Attribute): boolean =>
		a.type !== 'parent_event' || parentCandidates.some((e) => e.id === a.value);

	const commit = (next: Attribute[]) => {
		draft = next;
		onchange(next.filter(isComplete));
	};

	const TYPE_LABELS: Record<AttributeType, string> = {
		text: 'Text',
		image: 'Image',
		document: 'Document',
		url: 'URL',
		parent_event: 'Parent Event'
	};

	const update = (index: number, patch: Partial<Attribute>) =>
		commit(draft.map((a, i) => (i === index ? { ...a, ...patch } : a)));

	const changeType = (index: number, type: AttributeType) => update(index, { type, value: '' });

	const remove = (index: number) => commit(draft.filter((_, i) => i !== index));

	const move = (index: number, by: number) => {
		const next = [...draft];
		const [item] = next.splice(index, 1);
		next.splice(index + by, 0, item);
		commit(next);
	};

	/** An event has at most one Parent Event, so the type is offered only on that attribute. */
	const typesFor = (attr: Attribute): AttributeType[] => {
		const parentTaken = draft.some((a) => a.type === 'parent_event' && a.id !== attr.id);
		return ATTRIBUTE_TYPES.filter((t) => t !== 'parent_event' || !parentTaken);
	};

	const add = () => commit([...draft, { id: newId(), type: 'text', label: '', value: '' }]);

	const onFile = async (index: number, e: Event) => {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		if (!file) return;
		const ref = await upload(file);
		if (ref) update(index, { value: ref });
	};

	const href = (value: string): string =>
		isUploadRef(value) ? `/uploads/${uploadName(value)}` : value;
	const isSafeUrl = (value: string): boolean => /^https?:\/\//i.test(value) || isUploadRef(value);
	const eventTitle = (id: string): string => parentCandidates.find((e) => e.id === id)?.title ?? '';
	const textValue = (e: Event): string => (e.currentTarget as HTMLInputElement).value;
</script>

{#if draft.length}
	<ol class="attributes">
		{#each draft as attr, index (attr.id)}
			<li class="attribute" data-testid="attribute">
				<div class="row">
					<select
						class="type"
						aria-label="Attribute type"
						value={attr.type}
						onchange={(e) =>
							changeType(index, (e.currentTarget as HTMLSelectElement).value as AttributeType)}
					>
						{#each typesFor(attr) as type (type)}
							<option value={type}>{TYPE_LABELS[type]}</option>
						{/each}
					</select>
					<input
						class="label-input"
						aria-label="Attribute label"
						placeholder="Label"
						value={attr.label}
						onchange={(e) => update(index, { label: textValue(e) })}
					/>
					<div class="row-actions">
						<button
							type="button"
							class="ghost icon sm"
							title="Move up"
							aria-label="Move attribute up"
							disabled={index === 0}
							onclick={() => move(index, -1)}><Icon name="arrowUp" size="0.9em" /></button
						>
						<button
							type="button"
							class="ghost icon sm"
							title="Move down"
							aria-label="Move attribute down"
							disabled={index === draft.length - 1}
							onclick={() => move(index, 1)}><Icon name="arrowDown" size="0.9em" /></button
						>
						<button
							type="button"
							class="ghost icon sm danger"
							title="Remove"
							aria-label="Remove attribute"
							onclick={() => remove(index)}><Icon name="trash" size="0.9em" /></button
						>
					</div>
				</div>
				{#if attr.type === 'text'}
					<textarea
						aria-label="Attribute value"
						rows="2"
						placeholder="Value"
						value={attr.value}
						onchange={(e) => update(index, { value: textValue(e) })}></textarea>
				{:else if attr.type === 'url'}
					<input
						aria-label="Attribute value"
						type="url"
						placeholder="https://…"
						value={attr.value}
						onchange={(e) => update(index, { value: textValue(e) })}
					/>
					{#if isSafeUrl(attr.value)}<a
							class="open"
							href={attr.value}
							target="_blank"
							rel="noopener noreferrer"><Icon name="external" size="0.9em" /> Open link</a
						>{/if}
				{:else if attr.type === 'image'}
					{#if attr.value && isSafeUrl(attr.value)}<img
							src={href(attr.value)}
							alt={attr.label}
						/>{/if}
					<input
						aria-label="Image URL"
						type="url"
						placeholder="Image URL, or upload below"
						value={isUploadRef(attr.value) ? '' : attr.value}
						onchange={(e) => update(index, { value: textValue(e) })}
					/>
					<input
						aria-label="Upload image"
						type="file"
						accept="image/*"
						onchange={(e) => onFile(index, e)}
					/>
				{:else if attr.type === 'document'}
					<input aria-label="Upload document" type="file" onchange={(e) => onFile(index, e)} />
					{#if isUploadRef(attr.value)}<a
							class="open"
							href={href(attr.value)}
							target="_blank"
							rel="noopener"><Icon name="file" size="0.9em" /> Open document</a
						>{/if}
				{:else}
					<select
						aria-label="Parent Event"
						value={attr.value}
						onchange={(e) => update(index, { value: (e.currentTarget as HTMLSelectElement).value })}
					>
						<option value="" disabled>Choose an event…</option>
						{#each parentCandidates as other (other.id)}
							<option value={other.id}>{other.title}</option>
						{/each}
					</select>
					{#if eventTitle(attr.value)}
						<button type="button" class="link open" onclick={() => onopen(attr.value)}>
							<Icon name="link" size="0.9em" /> Open parent “{eventTitle(attr.value)}”
						</button>
					{/if}
				{/if}
			</li>
		{/each}
	</ol>
{:else}
	<p class="empty">Add notes, links, images, documents, or a Parent Event.</p>
{/if}
<button type="button" class="add" onclick={add}
	><Icon name="plus" strokeWidth={2.2} /> Add attribute</button
>

<style>
	.attributes {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.5rem;
	}
	.attribute {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.45rem;
		padding: 0.6rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface-2);
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}
	.type {
		flex: 0 0 7.2rem;
		width: 7.2rem;
		font-size: 0.8125rem;
		font-weight: 600;
		color: var(--ink-2);
	}
	.label-input {
		flex: 1 1 auto;
		width: 0;
	}
	.row-actions {
		display: flex;
		flex: none;
	}
	.attribute :global(textarea),
	.attribute :global(input:not([type='file'])),
	.attribute > :global(select) {
		width: 100%;
	}
	img {
		display: block;
		max-width: 100%;
		max-height: 12rem;
		object-fit: contain;
		border-radius: var(--radius-sm);
		background: var(--surface);
		border: 1px solid var(--line);
	}
	.open {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		justify-self: start;
		font-size: 0.8125rem;
		font-weight: 600;
		text-decoration: none;
	}
	.open:hover {
		text-decoration: underline;
	}
	.empty {
		margin: 0;
		font-size: 0.8125rem;
		color: var(--muted);
	}
	.add {
		justify-self: start;
		background: transparent;
		border-style: dashed;
		box-shadow: none;
		color: var(--ink-2);
	}
	.add:hover:not(:disabled) {
		color: var(--accent);
		border-color: var(--accent-line);
		background: var(--accent-soft);
	}
</style>
