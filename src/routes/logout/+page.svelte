<svelte:head><title>Sign out · Timeline</title></svelte:head>

<main>
	<section aria-labelledby="logout-heading">
		<h1 id="logout-heading">Sign out?</h1>
		<p>You will need the shared password to open your timelines again.</p>
		<form method="POST"><button type="submit" class="primary">Sign out</button></form>
		<a href="/">Back to timelines</a>
	</section>
</main>

<style>
	main {
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: 1.5rem;
	}
	section {
		width: min(100%, 25rem);
		padding: 2rem;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
	}
	h1 {
		font-family: var(--font-display);
	}
	p {
		color: var(--muted);
	}
	form {
		margin: 1.5rem 0;
	}
</style>
