<script lang="ts">
	/**
	 * A round portrait, or the name's first letter. `ring` circles it for a
	 * story: white while there's one you haven't seen, grey once you have.
	 */
	let {
		image,
		name,
		size = 'w-10 h-10',
		text = 'text-base',
		ring = 'none',
		mine = false
	}: {
		image: string | null;
		name: string;
		/** Tailwind width and height. */
		size?: string;
		/** Tailwind text size for the letter. */
		text?: string;
		ring?: 'none' | 'new' | 'seen';
		/** Your own: the letter on the accent. */
		mine?: boolean;
	} = $props();
</script>

<span
	class="inline-flex flex-shrink-0 rounded-full {ring === 'new'
		? 'p-[2px] bg-gradient-to-tr from-[var(--accent-secondary)] to-[var(--accent-primary)]'
		: ring === 'seen'
			? 'p-[2px] bg-[var(--border-secondary)]'
			: ''}"
>
	<span class="inline-flex rounded-full {ring !== 'none' ? 'p-[2px] bg-[var(--bg-primary)]' : ''}">
		{#if image}
			<img src={image} alt="" class="{size} rounded-full object-cover" />
		{:else}
			<span
				class="{size} {text} rounded-full flex items-center justify-center font-bold {mine
					? 'bg-[var(--accent-primary)] text-[var(--on-accent)]'
					: 'bg-[var(--bg-tertiary)] text-[var(--text-primary)]'}"
				aria-hidden="true"
			>
				{name.charAt(0).toUpperCase()}
			</span>
		{/if}
	</span>
</span>
