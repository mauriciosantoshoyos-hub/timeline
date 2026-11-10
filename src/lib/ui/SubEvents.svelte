<script lang="ts">
	import { MAX_DEPTH } from '../domain/hierarchy';
	import type { TimelineEvent } from '../domain/model';
	import { describeWhen } from '../domain/when';
	import Icon from './Icon.svelte';

	type Props = {
		subEvents: readonly TimelineEvent[];
		/** False when the event is already at the deepest level. */
		canCreate: boolean;
		oncreate: () => void;
		onopen: (eventId: string) => void;
	};
	let { subEvents, canCreate, oncreate, onopen }: Props = $props();
</script>

{#if subEvents.length}
	<ul class="sub-events">
		{#each subEvents as sub (sub.id)}
			<li>
				<button type="button" class="link" onclick={() => onopen(sub.id)}>
					<Icon name="link" size="0.9em" />
					{sub.title}
				</button>
				<span class="when">{describeWhen(sub)}</span>
			</li>
		{/each}
	</ul>
{:else}
	<p class="empty">No sub-events.</p>
{/if}
{#if canCreate}
	<button type="button" class="add" onclick={oncreate}>
		<Icon name="plus" strokeWidth={2.2} /> Create Sub-Event
	</button>
{:else}
	<p class="empty">
		Sub-events can only go {MAX_DEPTH} levels deep, so this event can't have its own.
	</p>
{/if}

<style>
	.sub-events {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.35rem;
	}
	li {
		display: grid;
		gap: 0.1rem;
	}
	.when {
		font-size: 0.75rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.empty {
		margin: 0;
		font-size: 0.8125rem;
		color: var(--faint);
	}
	.add {
		justify-self: start;
	}
</style>
