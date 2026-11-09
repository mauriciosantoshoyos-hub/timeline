<script lang="ts">
	import LoginForm from '#lib/ui/LoginForm.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head><title>Sign in · Timeline</title></svelte:head>
<LoginForm error={form?.error} />
