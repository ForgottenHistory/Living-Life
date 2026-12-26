<script lang="ts">
	import { onMount } from 'svelte';
	import { frameLoop } from '$lib/components/computer/arcade/draw';
	import { PATROL, guards, spotted, type PatrolLock } from '$lib/game/hackLocks';
	import { catchIt, thud } from './sounds.svelte';

	/**
	 * A patrol: walk from the left to the door on the right without touching a
	 * guard, with the arrow keys or by holding the mouse where you want to go.
	 */
	let { lock, busy, onCross }: { lock: PatrolLock; busy: boolean; onCross: (through: boolean) => Promise<unknown> } = $props();

	const { width, height, start, door, lane: laneWidth, you: size, pace } = PATROL;
	/** How long you stand there after walking into one, and how far before its lane you're put back. */
	const STUNNED = 0.6;
	const BACK = laneWidth / 2 + size + 10;

	let seconds = $state(0);
	let x = $state(start as number);
	let y = $state(height / 2);
	/** Seconds left of standing there after one got you, and where you go then. */
	let hurt = $state(0);
	let backTo = start as number;
	let through = $state(false);
	let moved = $state(false);
	let room = $state<SVGSVGElement | null>(null);

	const held: Record<string, boolean> = {};
	const WAYS: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
	/** Where the mouse wants you, while it's down. */
	let goal: { x: number; y: number } | null = null;

	function aim(event: PointerEvent) {
		const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(room!.getScreenCTM()!.inverse());
		goal = { x: at.x, y: at.y };
	}
	function letGo() {
		goal = null;
		for (const key in held) held[key] = false;
	}
	function onKey(event: KeyboardEvent) {
		if (!(event.key in WAYS)) return;
		event.preventDefault();
		event.stopPropagation();
		// A key held since before they got you doesn't walk you on
		if (!event.repeat) held[event.key] = event.type === 'keydown';
	}

	async function reach() {
		through = true;
		catchIt(4);
		await onCross(true);
		// Still here: it didn't go through
		through = false;
		[x, y] = [start, height / 2];
	}

	onMount(() =>
		frameLoop((dt) => {
			seconds += dt;
			if (through) return;
			if (hurt > 0) {
				hurt -= dt;
				if (hurt <= 0) x = backTo;
				return;
			}
			let [dx, dy] = [0, 0];
			let most = pace * dt;
			for (const key in WAYS) if (held[key]) [dx, dy] = [dx + WAYS[key][0], dy + WAYS[key][1]];
			if (goal && dx === 0 && dy === 0) {
				[dx, dy] = [goal.x - x, goal.y - y];
				// Stops where the mouse is
				most = Math.min(most, Math.hypot(dx, dy));
			}
			const far = Math.hypot(dx, dy);
			if (far > 0) {
				moved = true;
				x = Math.max(size, Math.min(width - size, x + (dx / far) * most));
				y = Math.max(size, Math.min(height - size, y + (dy / far) * most));
			}
			const by = spotted(lock, x, y, seconds);
			if (by) {
				hurt = STUNNED;
				backTo = by.x - BACK;
				letGo();
				thud();
				onCross(false);
			} else if (x >= door && !busy) reach();
		})
	);
</script>

<svelte:window onkeydowncapture={onKey} onkeyupcapture={onKey} onpointerup={letGo} onpointercancel={letGo} onblur={letGo} />

<div class="w-full max-w-3xl space-y-3 text-center">
	<p class="text-lg font-bold">Get to the <span class="hack-green">door</span>. Don't touch <span class="hack-red">red</span>.</p>
	<svg
		bind:this={room}
		viewBox="0 0 {width} {height}"
		class="hack-panel w-full h-auto max-h-[32vh] @4xl:max-h-[55vh] select-none touch-none cursor-pointer"
		role="application"
		aria-label="Walk to the door on the right without touching the guards"
		onpointerdown={aim}
		onpointermove={(event) => goal && aim(event)}
	>
		{#each lock.lanes as lane (lane.x)}
			<rect x={lane.x - laneWidth / 2} y="0" width={laneWidth} {height} fill="var(--hack-line)" opacity="0.35" />
			{#each guards(lane, seconds) as top, i (i)}
				<rect x={lane.x - laneWidth / 2} y={top} width={laneWidth} height={lane.guard} rx="6" fill="var(--hack-red)" />
			{/each}
		{/each}
		<rect x={door} y="0" width={width - door} {height} fill="var(--hack-green)" opacity={through ? 0.9 : 0.25} />
		<text x={(door + width) / 2} y={height / 2} text-anchor="middle" dominant-baseline="central" font-size="26" font-weight="900" fill={through ? 'var(--hack-ink)' : 'var(--hack-green)'} transform="rotate(90 {(door + width) / 2} {height / 2})">DOOR</text>
		<circle cx={x} cy={y} r={size} fill={hurt > 0 ? 'var(--hack-red)' : 'var(--hack-cyan)'} stroke="var(--hack-text)" stroke-width="3" />
		{#if !moved}<text {x} y={y - 24} text-anchor="middle" font-size="20" font-weight="900" fill="var(--hack-cyan)">YOU</text>{/if}
	</svg>
	<p class="text-sm hack-dim">Arrow keys, or hold the mouse where you want to go.</p>
</div>
