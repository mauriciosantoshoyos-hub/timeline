<script lang="ts">
	import {
		ATTRIBUTE_TYPES,
		isUploadRef,
		uploadName,
		type Attribute,
		type AttributeType,
		type TimelineEvent
	} from '../domain/model';

	type Props = {
		attributes: readonly Attribute[];
		otherEvents: readonly TimelineEvent[];
		newId: () => string;
		upload: (file: File) => Promise<string | null>;
		onchange: (attributes: Attribute[]) => void;
		onopen: (eventId: string) => void;
	};
	let { attributes, otherEvents, newId, upload, onchange, onopen }: Props = $props();

	const TYPE_LABELS: Record<AttributeType, string> = {
		text: 'Text',
		image: 'Image',
		document: 'Document',
		url: 'URL',
		event_link: 'Link to event'
	};

	const update = (index: number, patch: Partial<Attribute>) =>
		onchange(attributes.map((a, i) => (i === index ? { ...a, ...patch } : a)));

	const changeType = (index: number, type: AttributeType) => update(index, { type, value: '' });

	const remove = (index: number) => onchange(attributes.filter((_, i) => i !== index));

	const move = (index: number, by: number) => {
		const next = [...attributes];
		const [item] = next.splice(index, 1);
		next.splice(index + by, 0, item);
		onchange(next);
	};

	const add = () => onchange([...attributes, { id: newId(), type: 'text', label: '', value: '' }]);

	const onFile = async (index: number, e: Event) => {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		if (!file) return;
		const ref = await upload(file);
		if (ref) update(index, { value: ref });
	};

	const href = (value: string): string =>
		isUploadRef(value) ? `/uploads/${uploadName(value)}` : value;
	const isSafeUrl = (value: string): boolean => /^https?:\/\//i.test(value) || isUploadRef(value);
	const eventTitle = (id: string): string => otherEvents.find((e) => e.id === id)?.title ?? '';
	const textValue = (e: Event): string => (e.currentTarget as HTMLInputElement).value;
</script>

<ol class="attributes">
	{#each attributes as attr, index (attr.id)}
		<li class="attribute" data-testid="attribute">
			<div class="row">
				<select
					aria-label="Attribute type"
					value={attr.type}
					onchange={(e) =>
						changeType(index, (e.currentTarget as HTMLSelectElement).value as AttributeType)}
				>
					{#each ATTRIBUTE_TYPES as type (type)}
						<option value={type}>{TYPE_LABELS[type]}</option>
					{/each}
				</select>
				<input
					aria-label="Attribute label"
					placeholder="Label"
					value={attr.label}
					onchange={(e) => update(index, { label: textValue(e) })}
				/>
				<button
					type="button"
					title="Move up"
					aria-label="Move attribute up"
					disabled={index === 0}
					onclick={() => move(index, -1)}>↑</button
				>
				<button
					type="button"
					title="Move down"
					aria-label="Move attribute down"
					disabled={index === attributes.length - 1}
					onclick={() => move(index, 1)}>↓</button
				>
				<button
					type="button"
					title="Remove"
					aria-label="Remove attribute"
					onclick={() => remove(index)}>✕</button
				>
			</div>
			{#if attr.type === 'text'}
				<textarea
					aria-label="Attribute value"
					rows="2"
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
				{#if isSafeUrl(attr.value)}<a href={attr.value} target="_blank" rel="noopener noreferrer"
						>Open link</a
					>{/if}
			{:else if attr.type === 'image'}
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
				{#if attr.value && isSafeUrl(attr.value)}<img
						src={href(attr.value)}
						alt={attr.label}
					/>{/if}
			{:else if attr.type === 'document'}
				<input aria-label="Upload document" type="file" onchange={(e) => onFile(index, e)} />
				{#if isUploadRef(attr.value)}<a href={href(attr.value)} target="_blank" rel="noopener"
						>Open document</a
					>{/if}
			{:else}
				<select
					aria-label="Linked event"
					value={attr.value}
					onchange={(e) => update(index, { value: (e.currentTarget as HTMLSelectElement).value })}
				>
					<option value="" disabled>Choose an event…</option>
					{#each otherEvents as other (other.id)}
						<option value={other.id}>{other.title}</option>
					{/each}
				</select>
				{#if eventTitle(attr.value)}
					<button type="button" class="link" onclick={() => onopen(attr.value)}
						>Open “{eventTitle(attr.value)}”</button
					>
				{/if}
			{/if}
		</li>
	{/each}
</ol>
<button type="button" onclick={add}>+ Add attribute</button>

<style>
	.attributes {
		list-style: none;
		padding: 0;
		margin: 0 0 8px;
		display: grid;
		gap: 8px;
	}
	.attribute {
		display: grid;
		gap: 4px;
		padding: 8px;
		border: 1px solid #e5e7eb;
		border-radius: 6px;
	}
	.row {
		display: flex;
		gap: 4px;
	}
	.row input {
		flex: 1;
		min-width: 0;
	}
	img {
		max-width: 100%;
		max-height: 160px;
		object-fit: contain;
	}
	.link {
		background: none;
		border: 0;
		color: #1d4ed8;
		text-align: left;
		padding: 0;
		cursor: pointer;
	}
</style>
