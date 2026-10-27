<script lang="ts">
	import Icon from './Icon.svelte';
	import Popover from './Popover.svelte';
	import { DEFAULT_SCALE, SCALE_STEPS, type Settings, type Theme } from './settings.svelte';

	let { settings }: { settings: Settings } = $props();

	const THEMES: { value: Theme; label: string; icon: 'monitor' | 'sun' | 'moon' }[] = [
		{ value: 'system', label: 'System', icon: 'monitor' },
		{ value: 'light', label: 'Light', icon: 'sun' },
		{ value: 'dark', label: 'Dark', icon: 'moon' }
	];

	const stepIndex = $derived(
		Math.max(
			0,
			SCALE_STEPS.findIndex((s) => s >= settings.scale - 0.001)
		)
	);
</script>

<svelte:window
	onkeydown={(e) => {
		if (!(e.ctrlKey || e.metaKey) || !e.altKey) return;
		const action = {
			'=': settings.grow,
			'+': settings.grow,
			'-': settings.shrink,
			'0': settings.resetScale
		}[e.key];
		if (!action) return;
		e.preventDefault();
		action.call(settings);
	}}
/>

<button
	type="button"
	class="ghost icon"
	aria-label="Switch to {settings.resolvedTheme === 'dark' ? 'light' : 'dark'} mode"
	title="Switch to {settings.resolvedTheme === 'dark' ? 'light' : 'dark'} mode"
	onclick={() => settings.toggleTheme()}
>
	<Icon name={settings.resolvedTheme === 'dark' ? 'sun' : 'moon'} size="1.15em" />
</button>

<Popover label="Display settings" title="Display settings" triggerClass="ghost icon" align="end">
	{#snippet trigger()}<Icon name="type" size="1.1em" />{/snippet}
	{#snippet content()}
		<div class="menu">
			<div class="group">
				<span class="eyebrow">Theme</span>
				<div class="segmented" role="radiogroup" aria-label="Theme">
					{#each THEMES as t (t.value)}
						<button
							type="button"
							role="radio"
							aria-checked={settings.theme === t.value}
							class:on={settings.theme === t.value}
							onclick={() => (settings.theme = t.value)}
						>
							<Icon name={t.icon} />
							{t.label}
						</button>
					{/each}
				</div>
			</div>

			<div class="group">
				<div class="row-between">
					<span class="eyebrow">Text size</span>
					<span class="value">{Math.round(settings.scale * 100)}%</span>
				</div>
				<div class="scale">
					<button
						type="button"
						class="icon sm"
						aria-label="Smaller text"
						disabled={!settings.canShrink}
						onclick={() => settings.shrink()}><span class="a small">A</span></button
					>
					<input
						type="range"
						min="0"
						max={SCALE_STEPS.length - 1}
						step="1"
						value={stepIndex}
						aria-label="Text size"
						aria-valuetext="{Math.round(settings.scale * 100)}%"
						oninput={(e) => (settings.scale = SCALE_STEPS[Number(e.currentTarget.value)])}
					/>
					<button
						type="button"
						class="icon sm"
						aria-label="Larger text"
						disabled={!settings.canGrow}
						onclick={() => settings.grow()}><span class="a large">A</span></button
					>
				</div>
				<div class="row-between">
					<span class="hint"><kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>+</kbd> / <kbd>−</kbd></span>
					<button
						type="button"
						class="link"
						disabled={settings.scale === DEFAULT_SCALE}
						onclick={() => settings.resetScale()}>Reset</button
					>
				</div>
			</div>
		</div>
	{/snippet}
</Popover>

<style>
	.menu {
		display: grid;
		gap: 1rem;
	}
	.group {
		display: grid;
		gap: 0.5rem;
	}
	.segmented {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		padding: 0.2rem;
		gap: 0.2rem;
		background: var(--surface-2);
		border: 1px solid var(--line);
		border-radius: var(--radius);
	}
	.segmented button {
		height: 2rem;
		padding: 0 0.4rem;
		border: 0;
		box-shadow: none;
		background: transparent;
		color: var(--muted);
		font-size: 0.8125rem;
		border-radius: calc(var(--radius) - 0.15rem);
	}
	.segmented button.on {
		background: var(--surface);
		color: var(--ink);
		box-shadow: var(--shadow-sm);
		outline: 1px solid var(--line);
	}
	.row-between {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.value {
		font-variant-numeric: tabular-nums;
		font-weight: 600;
		font-size: 0.8125rem;
	}
	.scale {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: center;
		gap: 0.6rem;
	}
	.scale input {
		width: 100%;
	}
	.a {
		font-family: var(--font-display);
		font-weight: 600;
		line-height: 1;
	}
	.a.small {
		font-size: 0.75rem;
	}
	.a.large {
		font-size: 1.1rem;
	}
	.hint {
		font-size: 0.75rem;
		color: var(--muted);
	}
</style>
