<script lang="ts">
	let { error }: { error?: string } = $props();
</script>

<main class="login-page">
	<section class="login-card" aria-labelledby="login-heading">
		<span class="eyebrow">Your timelines</span>
		<h1 id="login-heading">Welcome back</h1>
		<p>Enter the shared password to open this workspace.</p>
		<form method="POST">
			<label for="password">Password</label>
			<input
				id="password"
				name="password"
				type="password"
				autocomplete="current-password"
				required
				maxlength="1024"
				aria-invalid={error ? 'true' : undefined}
				aria-describedby={error ? 'login-error' : undefined}
			/>
			{#if error}<p id="login-error" role="alert">{error}</p>{/if}
			<button type="submit" class="primary">Sign in</button>
		</form>
	</section>
</main>

<style>
	.login-page {
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: 1.5rem;
	}
	.login-card {
		width: min(100%, 25rem);
		padding: 2rem;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		box-shadow: var(--shadow);
	}
	h1 {
		font-family: var(--font-display);
		font-size: 2rem;
		margin-top: 0.5rem;
	}
	p {
		color: var(--muted);
		margin: 0.75rem 0 1.5rem;
	}
	form {
		display: grid;
		gap: 0.75rem;
	}
	label {
		font-weight: 600;
	}
	input,
	button {
		width: 100%;
		min-height: 2.75rem;
	}
	[role='alert'] {
		color: var(--danger);
		margin: 0;
	}
</style>
