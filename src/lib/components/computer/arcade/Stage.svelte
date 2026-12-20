<script lang="ts">
	import { onMount } from 'svelte';

	/**
	 * The canvas an arcade game draws on: `width` × `height` logical pixels,
	 * scaled to fit the space it's given (sharp on high-DPI screens). Keys
	 * only reach the game while the canvas has focus, so typing in another
	 * window doesn't steer it; losing focus pauses the game (`focused`).
	 * Pointer positions come in logical pixels.
	 */
	let {
		width,
		height,
		ctx = $bindable(null),
		focused = $bindable(false),
		onKey,
		onPointer
	}: {
		width: number;
		height: number;
		ctx?: CanvasRenderingContext2D | null;
		focused?: boolean;
		onKey?: (event: KeyboardEvent, down: boolean) => void;
		onPointer?: (x: number, y: number, kind: 'move' | 'down' | 'up') => void;
	} = $props();

	let canvas: HTMLCanvasElement;
	let areaW = $state(0);
	let areaH = $state(0);
	let scale = $derived(areaW && areaH ? Math.min(areaW / width, areaH / height) : 1);

	onMount(() => {
		const dpr = window.devicePixelRatio || 1;
		canvas.width = Math.round(width * dpr);
		canvas.height = Math.round(height * dpr);
		const context = canvas.getContext('2d')!;
		context.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx = context;
		canvas.focus();
	});

	function pointer(event: PointerEvent, kind: 'move' | 'down' | 'up') {
		const rect = canvas.getBoundingClientRect();
		onPointer?.(((event.clientX - rect.left) / rect.width) * width, ((event.clientY - rect.top) / rect.height) * height, kind);
	}

	// Game keys shouldn't scroll the window or press buttons
	const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Spacebar']);

	function key(event: KeyboardEvent, down: boolean) {
		if (GAME_KEYS.has(event.key)) event.preventDefault();
		onKey?.(event, down);
	}
</script>

<div class="w-full h-full min-h-0 flex items-center justify-center" bind:clientWidth={areaW} bind:clientHeight={areaH}>
	<canvas
		bind:this={canvas}
		tabindex="0"
		aria-label="Game"
		style="width: {width * scale}px; height: {height * scale}px"
		class="rounded-xl outline-none ring-2 ring-[var(--arcade-purple)]/40 focus:ring-[var(--arcade-cyan)]/70 touch-none"
		onkeydown={(e) => key(e, true)}
		onkeyup={(e) => key(e, false)}
		onfocus={() => (focused = true)}
		onblur={() => (focused = false)}
		onpointermove={(e) => pointer(e, 'move')}
		onpointerdown={(e) => {
			canvas.focus();
			pointer(e, 'down');
		}}
		onpointerup={(e) => pointer(e, 'up')}
	></canvas>
</div>
