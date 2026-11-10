<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';
	import type { SectionState } from './sectionState.svelte';

	type Props = { id: string; title: string; sections: SectionState; children: Snippet };
	let { id, title, sections, children }: Props = $props();

	const open = $derived(sections.isOpen(id));
	const bodyId = $derived(`section-${id}`);
</script>

<section class:open>
	<h3>
		<button
			type="button"
			class="toggle eyebrow"
			aria-expanded={open}
			aria-controls={bodyId}
			onclick={() => sections.toggle(id)}
		>
			<Icon name={open ? 'chevronDown' : 'chevronRight'} size="0.95em" strokeWidth={2.2} />
			{title}
		</button>
	</h3>
	{#if open}
		<div class="content" id={bodyId}>
			{@render children()}
		</div>
	{/if}
</section>

<style>
	section {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.75rem;
	}
	section + :global(section) {
		padding-top: 1.25rem;
		border-top: 1px solid var(--line);
	}
	h3 {
		margin: 0;
	}
	.toggle {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		width: 100%;
		margin: -0.25rem 0;
		padding: 0.25rem 0;
		border: 0;
		background: none;
		color: inherit;
		text-align: left;
		cursor: pointer;
	}
	.toggle:hover {
		color: var(--ink);
	}
	.content {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.75rem;
	}
</style>
