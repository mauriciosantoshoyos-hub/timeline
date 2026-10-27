<script lang="ts">
	import { ICONS, type IconName, type IconShape } from './icons';

	type Props = { name: IconName; size?: number | string; strokeWidth?: number; label?: string };
	let { name, size = '1.05em', strokeWidth = 1.9, label }: Props = $props();

	const shapes = $derived(ICONS[name] as readonly IconShape[]);
</script>

<svg
	class="icon"
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width={strokeWidth}
	stroke-linecap="round"
	stroke-linejoin="round"
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
>
	{#each shapes as shape, i (i)}
		{#if 'd' in shape}
			<path d={shape.d} />
		{:else if 'c' in shape}
			<circle cx={shape.c[0]} cy={shape.c[1]} r={shape.c[2]} />
		{:else}
			<rect x={shape.r[0]} y={shape.r[1]} width={shape.r[2]} height={shape.r[3]} rx={shape.r[4]} />
		{/if}
	{/each}
</svg>

<style>
	.icon {
		flex: none;
		display: block;
	}
</style>
