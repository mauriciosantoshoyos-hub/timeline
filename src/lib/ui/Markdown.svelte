<script lang="ts">
	import DOMPurify from 'dompurify';
	import { marked } from 'marked';

	let { source }: { source: string } = $props();

	const html = $derived(DOMPurify.sanitize(marked.parse(source, { async: false })));
</script>

<div class="markdown">
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitized by DOMPurify above -->
	{@html html}
</div>

<style>
	.markdown {
		font-size: 0.875rem;
		line-height: 1.6;
		color: var(--ink-2);
		overflow-wrap: anywhere;
	}
	.markdown :global(> :first-child) {
		margin-top: 0;
	}
	.markdown :global(> :last-child) {
		margin-bottom: 0;
	}
	.markdown :global(p),
	.markdown :global(ul),
	.markdown :global(ol),
	.markdown :global(blockquote),
	.markdown :global(pre) {
		margin: 0 0 0.65em;
	}
	.markdown :global(ul),
	.markdown :global(ol) {
		padding-left: 1.3em;
	}
	.markdown :global(h1),
	.markdown :global(h2),
	.markdown :global(h3),
	.markdown :global(h4) {
		font-family: var(--font-display);
		font-size: 1.05rem;
		font-weight: 600;
		color: var(--ink);
		margin: 0.9em 0 0.35em;
		line-height: 1.3;
	}
	.markdown :global(strong) {
		color: var(--ink);
	}
	.markdown :global(blockquote) {
		padding-left: 0.8em;
		border-left: 3px solid var(--accent-line);
		color: var(--muted);
		font-style: italic;
	}
	.markdown :global(code) {
		font-family: var(--font-mono);
		font-size: 0.85em;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 0.25rem;
		padding: 0.05em 0.3em;
	}
	.markdown :global(pre) {
		overflow-x: auto;
		padding: 0.6em 0.75em;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
	}
	.markdown :global(pre code) {
		border: 0;
		padding: 0;
		background: none;
	}
	.markdown :global(img) {
		max-width: 100%;
		border-radius: var(--radius-sm);
	}
	.markdown :global(hr) {
		border: 0;
		border-top: 1px solid var(--line);
		margin: 1em 0;
	}
	.markdown :global(table) {
		border-collapse: collapse;
		font-size: 0.8125rem;
	}
	.markdown :global(th),
	.markdown :global(td) {
		border: 1px solid var(--line);
		padding: 0.25em 0.5em;
	}
</style>
