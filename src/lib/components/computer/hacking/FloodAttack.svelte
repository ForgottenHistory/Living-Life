<script lang="ts">
	import { onMount } from 'svelte';
	import { frameLoop } from '$lib/components/computer/arcade/draw';
	import { ATTACKS, FLOOD } from '$lib/game/hackAttacks';
	import type { Tier } from '$lib/game/hacking';
	import { hackColors } from './draw';
	import { catchIt, thud } from './sounds.svelte';

	/** Packets raining on your computer: catch them on the shield, with the mouse or the arrow keys. */
	let { tier, onDone }: { tier: Tier; onDone: (won: boolean) => void } = $props();

	// svelte-ignore state_referenced_locally
	const { packets, misses, fall } = FLOOD[tier];
	const W = 1000;
	const H = 440;
	const SHIELD = 170;
	const SHIELD_Y = H - 26;
	/** Pixels a second, with the keys. */
	const KEY_SPEED = 1100;
	/** Seconds to get ready, and to spare at the end. */
	const READY = 1.2;
	const SPARE = 1.5;

	let canvas = $state<HTMLCanvasElement | null>(null);
	let missed = $state(0);
	let gone = $state(0);
	let x = W / 2;
	const held = { left: false, right: false };

	function point(event: PointerEvent) {
		const box = canvas!.getBoundingClientRect();
		x = ((event.clientX - box.left) / box.width) * W;
	}
	function onKey(event: KeyboardEvent, down: boolean) {
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
		event.preventDefault();
		event.stopPropagation();
		held[event.key === 'ArrowLeft' ? 'left' : 'right'] = down;
	}

	onMount(() => {
		const g = canvas!.getContext('2d')!;
		const { green, red, amber, line } = hackColors(['green', 'red', 'amber', 'line']);
		const every = (ATTACKS.flood.ms[tier] / 1000 - READY - fall - SPARE) / packets;
		const rain = Array.from({ length: packets }, (_, i) => ({ at: READY + i * every, x: 50 + Math.random() * (W - 100), state: 'falling' as 'falling' | 'caught' | 'missed' }));
		let time = 0;
		let flash = 0;

		return frameLoop((dt) => {
			time += dt;
			flash = Math.max(0, flash - dt);
			x += ((held.right ? 1 : 0) - (held.left ? 1 : 0)) * KEY_SPEED * dt;
			x = Math.max(SHIELD / 2, Math.min(W - SHIELD / 2, x));

			g.clearRect(0, 0, W, H);
			g.fillStyle = line;
			for (let i = 0; i < W; i += 50) g.fillRect(i, 0, 1, H);
			for (const p of rain) {
				if (p.state !== 'falling' || time < p.at) continue;
				const y = ((time - p.at) / fall) * SHIELD_Y;
				if (y >= SHIELD_Y) {
					p.state = Math.abs(p.x - x) <= SHIELD / 2 + 14 ? 'caught' : 'missed';
					gone++;
					if (p.state === 'caught') catchIt(gone % 6);
					else {
						missed++;
						flash = 0.2;
						thud();
					}
					continue;
				}
				g.fillStyle = red;
				g.fillRect(p.x - 13, y - 13, 26, 26);
				g.globalAlpha = 0.35;
				g.fillRect(p.x - 5, y - 60, 10, 44);
				g.globalAlpha = 1;
			}
			g.fillStyle = flash > 0 ? amber : green;
			g.fillRect(x - SHIELD / 2, SHIELD_Y, SHIELD, 14);
			if (missed > misses) onDone(false);
			else if (gone >= packets) onDone(true);
		});
	});
</script>

<svelte:window onkeydowncapture={(event) => onKey(event, true)} onkeyupcapture={(event) => onKey(event, false)} onpointermove={point} />

<div class="w-full space-y-3" style="max-width: calc(50vh * {W} / {H})">
	<canvas bind:this={canvas} width={W} height={H} class="w-full hack-panel touch-none cursor-none" aria-label="Packets coming down"></canvas>
	<p class="flex justify-between text-base font-bold tabular-nums">
		<span class="hack-green">{packets - gone} to go</span>
		<span class={missed >= misses ? 'hack-red' : 'hack-amber'}>{Math.max(0, misses - missed)} may still get past</span>
	</p>
</div>
