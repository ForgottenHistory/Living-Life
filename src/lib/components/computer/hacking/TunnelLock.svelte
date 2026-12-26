<script lang="ts">
	import { onMount } from 'svelte';
	import { frameLoop } from '$lib/components/computer/arcade/draw';
	import { TUNNEL_SHIELDS, holeAt, type TunnelLock } from '$lib/game/hackLocks';
	import { hackColors } from './draw';
	import { catchIt, thud } from './sounds.svelte';

	/** A tunnel: steer your packet through the holes in the walls, with the mouse or the arrow keys. */
	let { lock, onFly }: { lock: TunnelLock; onFly: (hits: number) => void } = $props();

	const W = 1100;
	const H = 460;
	const SHIP_X = 190;
	/** Pixels between two walls. */
	const APART = 330;
	const RADIUS = 13;
	/** Tunnel heights a second the packet can move. */
	const CLIMB = 1.35;
	/** Seconds before the first wall. */
	const LEAD = 1.7;

	let canvas = $state<HTMLCanvasElement | null>(null);
	let flying = $state(false);
	let hits = $state(0);
	let passed = $state(0);
	let aim = 0.5;
	const held = { up: false, down: false };

	function point(event: PointerEvent) {
		const box = canvas!.getBoundingClientRect();
		aim = Math.max(0, Math.min(1, (event.clientY - box.top) / box.height));
	}
	function onKey(event: KeyboardEvent, down: boolean) {
		if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
		event.preventDefault();
		event.stopPropagation();
		held[event.key === 'ArrowUp' ? 'up' : 'down'] = down;
		if (down) flying = true;
	}

	onMount(() => {
		const g = canvas!.getContext('2d')!;
		const { green, cyan, amber, red, line, text } = hackColors(['green', 'cyan', 'amber', 'red', 'line', 'text']);
		let y = 0.5;
		let time = 0;
		let hurt = 0;
		let over = false;
		const smashed: number[] = [];
		const trail: number[] = [];

		return frameLoop((dt) => {
			if (flying && !over) {
				time += dt;
				hurt = Math.max(0, hurt - dt);
				if (held.up || held.down) aim = Math.max(0, Math.min(1, y + (held.down ? 1 : -1) * CLIMB * 0.2));
				y += Math.max(-CLIMB * dt, Math.min(CLIMB * dt, aim - y));
				trail.unshift(y);
				trail.length = Math.min(trail.length, 26);
				const wall = lock.walls[passed];
				if (wall && time >= LEAD + passed * lock.every) {
					if (Math.abs(y - holeAt(wall, time)) > lock.height / 2 - RADIUS / H) {
						smashed.push(passed);
						hits++;
						hurt = 0.35;
						thud();
					} else catchIt(passed % 6);
					passed++;
				}
				if (hits >= TUNNEL_SHIELDS || passed >= lock.walls.length) {
					over = true;
					setTimeout(() => onFly(hits), 450);
				}
			}

			g.clearRect(0, 0, W, H);
			g.strokeStyle = line;
			g.lineWidth = 1;
			const drift = (time * APART) / lock.every;
			for (let x = -(drift % 55); x < W; x += 55) g.strokeRect(x, -1, 0, H + 2);
			lock.walls.forEach((wall, i) => {
				const x = SHIP_X + ((LEAD + i * lock.every - time) / lock.every) * APART;
				if (!flying || x < -20 || x > W + 20) return;
				const hole = holeAt(wall, time) * H;
				const half = (lock.height / 2) * H;
				g.fillStyle = smashed.includes(i) ? red : i < passed ? line : cyan;
				g.fillRect(x - 9, 0, 18, hole - half);
				g.fillRect(x - 9, hole + half, 18, H - hole - half);
			});
			trail.forEach((ty, i) => {
				g.globalAlpha = (1 - i / trail.length) * 0.5;
				g.fillStyle = hurt > 0 ? red : green;
				g.fillRect(SHIP_X - i * 7 - 10, ty * H - 4, 7, 8);
			});
			g.globalAlpha = 1;
			g.fillStyle = hurt > 0 ? red : green;
			g.beginPath();
			g.moveTo(SHIP_X + RADIUS + 6, y * H);
			g.lineTo(SHIP_X - RADIUS, y * H - RADIUS);
			g.lineTo(SHIP_X - RADIUS, y * H + RADIUS);
			g.fill();
			if (!flying) {
				g.fillStyle = text;
				g.textAlign = 'center';
				g.font = '900 44px ui-monospace, monospace';
				g.fillText('CLICK TO LAUNCH', W / 2 + 60, H / 2 - 6);
				g.fillStyle = amber;
				g.font = '700 24px ui-monospace, monospace';
				g.fillText('steer with the mouse or the arrow keys', W / 2 + 60, H / 2 + 36);
			}
		});
	});
</script>

<svelte:window onkeydowncapture={(event) => onKey(event, true)} onkeyupcapture={(event) => onKey(event, false)} onpointermove={(event) => flying && point(event)} />

<div class="w-full space-y-4" style="max-width: calc(50vh * {W} / {H})">
	<canvas
		bind:this={canvas}
		width={W}
		height={H}
		class="w-full hack-panel touch-none {flying ? 'cursor-none' : 'cursor-pointer'}"
		onpointerdown={(event) => {
			point(event);
			flying = true;
		}}
		aria-label="The tunnel: {passed} of {lock.walls.length} walls passed"
	></canvas>
	<div class="flex items-center justify-between text-sm">
		<span class="flex items-center gap-2"><span class="hack-dim">Shields</span>{#each { length: TUNNEL_SHIELDS }, i (i)}<span class="w-7 h-3 rounded-sm {i < TUNNEL_SHIELDS - hits ? 'bg-[var(--hack-green)]' : 'bg-[var(--hack-line)]'}"></span>{/each}</span>
		<span class="tabular-nums font-bold hack-cyan">Wall {passed}/{lock.walls.length}</span>
	</div>
</div>
