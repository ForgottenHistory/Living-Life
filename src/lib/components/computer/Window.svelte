<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * One window on the home computer's desktop: a title bar to drag it by
	 * (double-click to maximise), minimise / maximise / close, and a grip in
	 * the corner to resize it. Positioned with left/top, never a transform,
	 * so fixed dialogs inside the apps (Spark's, the meetup modal) aren't
	 * trapped in it. The desktop owns the geometry and stacking.
	 */
	let {
		title,
		icon,
		x = $bindable(),
		y = $bindable(),
		w = $bindable(),
		h = $bindable(),
		z,
		focused,
		maximized,
		minimized,
		bounds,
		onFocus,
		onClose,
		onMinimize,
		onMaximize,
		children
	}: {
		title: string;
		/** Icon paths (24×24, stroked), as the phone's. */
		icon: readonly string[];
		x: number;
		y: number;
		w: number;
		h: number;
		z: number;
		focused: boolean;
		maximized: boolean;
		minimized: boolean;
		/** The desktop's size, to keep the title bar reachable. */
		bounds: { width: number; height: number };
		onFocus: () => void;
		onClose: () => void;
		onMinimize: () => void;
		onMaximize: () => void;
		children: Snippet;
	} = $props();

	const MIN_W = 320;
	const MIN_H = 220;

	type Drag = { kind: 'move' | 'resize'; startX: number; startY: number; x: number; y: number; w: number; h: number };
	let drag: Drag | null = null;

	function start(kind: Drag['kind'], event: PointerEvent) {
		if (event.button !== 0 || (kind === 'move' && maximized)) return;
		// A click on a title bar button isn't a drag
		if ((event.target as Element).closest('button')) return;
		onFocus();
		drag = { kind, startX: event.clientX, startY: event.clientY, x, y, w, h };
		(event.currentTarget as Element).setPointerCapture(event.pointerId);
		event.preventDefault();
	}

	function move(event: PointerEvent) {
		if (!drag) return;
		const dx = event.clientX - drag.startX;
		const dy = event.clientY - drag.startY;
		if (drag.kind === 'move') {
			// Keep enough of the title bar on the desktop to grab it again
			x = Math.min(Math.max(drag.x + dx, 80 - drag.w), bounds.width - 80);
			y = Math.min(Math.max(drag.y + dy, 0), bounds.height - 40);
		} else {
			w = Math.max(MIN_W, Math.min(drag.w + dx, bounds.width - drag.x));
			h = Math.max(MIN_H, Math.min(drag.h + dy, bounds.height - drag.y));
		}
	}

	function end() {
		drag = null;
	}

	const BAR_BUTTON =
		'w-8 h-8 inline-flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] transition';
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<section
	class="absolute flex flex-col overflow-hidden bg-[var(--bg-primary)] border shadow-[0_24px_60px_-12px_var(--bg-primary)] {maximized
		? 'rounded-none border-transparent'
		: 'rounded-xl'} {focused ? 'border-[var(--border-secondary)]' : 'border-[var(--border-primary)]'} {minimized ? 'hidden' : ''}"
	style={maximized ? `left:0;top:0;width:100%;height:100%;z-index:${z}` : `left:${x}px;top:${y}px;width:${w}px;height:${h}px;z-index:${z}`}
	aria-label={title}
	onpointerdown={onFocus}
>
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<header
		class="flex items-center gap-2 pl-3 pr-1.5 h-11 flex-shrink-0 border-b border-[var(--border-primary)] select-none {focused
			? 'bg-[var(--bg-tertiary)]'
			: 'bg-[var(--bg-secondary)]'} {maximized ? '' : 'cursor-grab active:cursor-grabbing'}"
		onpointerdown={(e) => start('move', e)}
		onpointermove={move}
		onpointerup={end}
		onpointercancel={end}
		ondblclick={(e) => !(e.target as Element).closest('button') && onMaximize()}
	>
		<svg class="w-4 h-4 text-[var(--text-secondary)] flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
			{#each icon as d (d)}
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" {d} />
			{/each}
		</svg>
		<h2 class="text-sm font-semibold truncate {focused ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}">{title}</h2>
		<div class="ml-auto flex items-center">
			<button type="button" class={BAR_BUTTON} onclick={onMinimize} aria-label="Minimise {title}" title="Minimise">
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-width="2" d="M6 12h12" /></svg>
			</button>
			<button type="button" class={BAR_BUTTON} onclick={onMaximize} aria-label="{maximized ? 'Restore' : 'Maximise'} {title}" title={maximized ? 'Restore' : 'Maximise'}>
				{#if maximized}
					<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linejoin="round" stroke-width="1.8" d="M8 8V5h11v11h-3M5 8h11v11H5z" /></svg>
				{:else}
					<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="1" stroke-width="1.8" /></svg>
				{/if}
			</button>
			<button type="button" class="{BAR_BUTTON} hover:!bg-[var(--error)]/20 hover:!text-[var(--error)]" onclick={onClose} aria-label="Close {title}" title="Close">
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-width="2" d="M6 6l12 12M18 6L6 18" /></svg>
			</button>
		</div>
	</header>

	<div class="relative flex-1 min-h-0">
		{@render children()}
	</div>

	{#if !maximized}
		<div
			class="absolute right-0 bottom-0 w-4 h-4 cursor-nwse-resize"
			onpointerdown={(e) => start('resize', e)}
			onpointermove={move}
			onpointerup={end}
			onpointercancel={end}
			title="Resize"
		>
			<svg class="w-4 h-4 text-[var(--text-muted)]" viewBox="0 0 16 16" aria-hidden="true">
				<path d="M15 6L6 15M15 11l-4 4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
			</svg>
		</div>
	{/if}
</section>
