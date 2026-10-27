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
	.markdown :global(p) {
		margin: 0 0 0.5em;
	}
	.markdown {
		font-size: 0.9rem;
		overflow-wrap: anywhere;
	}
	.markdown :global(h1),
	.markdown :global(h2),
	.markdown :global(h3) {
		font-size: 1rem;
		margin: 0.4em 0;
	}
	.markdown :global(img) {
		max-width: 100%;
	}
</style>
