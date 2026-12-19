<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * One row of the city page's Do here: a title, a detail line, and on the
	 * right whatever the action needs (a button, or why it can't be done).
	 * Panels use it so every row looks the same.
	 */
	let {
		title,
		detail,
		highlight = false,
		children,
		below
	}: {
		title: string;
		detail?: string;
		/** Outlined in the accent (your job, your home). */
		highlight?: boolean;
		/** The right side: a button or a short reason. */
		children?: Snippet;
		/** Extra content under the row (a description, a list). */
		below?: Snippet;
	} = $props();
</script>

<div
	class="p-4 rounded-xl border bg-[var(--bg-secondary)] {highlight
		? 'border-[var(--accent-primary)]'
		: 'border-[var(--border-primary)]'}"
>
	<div class="flex items-center justify-between gap-4 flex-wrap">
		<div class="min-w-0">
			<p class="font-semibold text-[var(--text-primary)]">{title}</p>
			{#if detail}
				<p class="text-xs text-[var(--text-muted)] mt-1 tabular-nums">{detail}</p>
			{/if}
		</div>
		{#if children}
			<div class="flex items-center gap-2 flex-shrink-0">{@render children()}</div>
		{/if}
	</div>
	{#if below}{@render below()}{/if}
</div>
