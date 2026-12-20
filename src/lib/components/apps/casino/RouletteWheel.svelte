<script lang="ts">
	import { ROULETTE_NUMBERS, WHEEL_ORDER, rouletteColour } from '$lib/game/casino';
	import * as sound from './sounds.svelte';
	import { reducedMotion, sleep } from './shared';

	/**
	 * A European wheel: 37 numbered pockets in their real order, the green
	 * zero among them. `spinTo(n)` sends the wheel one way and the ball the
	 * other; the ball rattles round the rim, drops, and comes to rest in
	 * pocket n, then turns with the wheel.
	 */

	/** How long a spin runs, and when in it the ball drops off the rim. */
	const SPIN_MS = 4200;
	const DROP_AT = 0.72;
	/** Full turns each way, so it looks like a proper spin. */
	const WHEEL_TURNS = 3;
	const BALL_TURNS = 5;

	const STEP = 360 / ROULETTE_NUMBERS;
	/** Radii in the SVG's units: the ball's track on the rim, and the pockets it settles in. */
	const TRACK_R = 91;
	const POCKET_R = 66;

	let wheelDeg = $state(0);
	let ballDeg = $state(0);
	let ballR = $state(POCKET_R);
	let moving = $state(false);
	let landed = $state<number | null>(null);

	const FILL = { red: 'var(--casino-red)', black: 'var(--casino-pocket-black)', green: 'var(--casino-felt)' } as const;

	/** A pocket's wedge, between two angles (0 = the top, clockwise), from the cone to the rim. */
	function wedge(i: number): string {
		const a0 = ((i - 0.5) * STEP * Math.PI) / 180;
		const a1 = ((i + 0.5) * STEP * Math.PI) / 180;
		const [r0, r1] = [58, 86];
		const p = (r: number, a: number) => `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
		return `M ${p(r0, a0)} L ${p(r1, a0)} A ${r1} ${r1} 0 0 1 ${p(r1, a1)} L ${p(r0, a1)} A ${r0} ${r0} 0 0 0 ${p(r0, a0)} Z`;
	}

	/** Spin and land on `n`; resolves once the ball has settled. */
	export async function spinTo(n: number): Promise<void> {
		const pocket = WHEEL_ORDER.indexOf(n) * STEP;
		const quick = reducedMotion();
		const nextWheel = wheelDeg + (quick ? 0 : WHEEL_TURNS * 360 + Math.random() * 360);
		// The ball ends over its pocket, having gone the other way round at least BALL_TURNS times
		const target = nextWheel + pocket;
		const turns = Math.floor((ballDeg - BALL_TURNS * 360 - target) / 360);
		landed = null;
		if (quick) {
			wheelDeg = nextWheel;
			ballDeg = target;
			ballR = POCKET_R;
			landed = n;
			sound.ballDrop();
			return;
		}
		moving = true;
		ballR = TRACK_R;
		sound.ballLaunch();
		// Let the ball reach the rim before the long transitions start
		await sleep(30);
		wheelDeg = nextWheel;
		ballDeg = target + turns * 360;
		// The ball's ticks over the frets, slowing as it goes
		const start = performance.now();
		let gap = 45;
		while (performance.now() - start < SPIN_MS * DROP_AT) {
			sound.ballTick();
			await sleep(gap);
			gap *= 1.06;
		}
		ballR = POCKET_R;
		await sleep(SPIN_MS * (1 - DROP_AT) - 250);
		sound.ballDrop();
		await sleep(300);
		moving = false;
		landed = n;
	}
</script>

<div class="relative w-56 h-56 @md:w-64 @md:h-64">
	<svg viewBox="-100 -100 200 200" class="w-full h-full drop-shadow-[0_6px_10px_rgba(0,0,0,0.5)]" aria-label={landed !== null ? `The ball landed on ${landed}` : 'Roulette wheel'}>
		<!-- The bowl and its wooden rim, where the ball runs -->
		<circle r="99" fill="var(--casino-gold-deep)" />
		<circle r="96" fill="var(--casino-ink)" />
		<circle r="87" fill="var(--casino-gold)" />

		<!-- The turning part: pockets, numbers, frets and the cone -->
		<g class="wheel-spin" style="transform: rotate({wheelDeg}deg); transition-duration: {moving ? SPIN_MS : 0}ms">
			{#each WHEEL_ORDER as num, i (num)}
				<path d={wedge(i)} fill={FILL[rouletteColour(num)]} stroke="var(--casino-gold)" stroke-width="0.6" />
				<text
					x="0"
					y="-77"
					transform="rotate({i * STEP})"
					text-anchor="middle"
					dominant-baseline="middle"
					font-size="7.5"
					font-weight="900"
					fill="var(--casino-cream)"
					class={landed === num ? 'landed' : ''}>{num}</text
				>
			{/each}
			<circle r="58" fill="var(--casino-gold-deep)" />
			<circle r="50" fill="var(--casino-felt-deep)" stroke="var(--casino-gold)" stroke-width="1.5" />
			{#each [0, 45, 90, 135] as a (a)}
				<rect x="-2" y="-40" width="4" height="80" rx="2" fill="var(--casino-gold)" transform="rotate({a})" />
			{/each}
			<circle r="11" fill="var(--casino-gold-light)" stroke="var(--casino-gold-deep)" stroke-width="2" />
		</g>

		<!-- The ball: runs the rim one way, then drops into its pocket -->
		<g class="ball-spin" style="transform: rotate({ballDeg}deg); transition-duration: {moving ? SPIN_MS : 0}ms">
			<g class="ball-drop" style="transform: translateY({-ballR}px); transition-duration: {moving ? SPIN_MS * (1 - DROP_AT) : 0}ms">
				<circle r="4.2" fill="var(--casino-cream)" stroke="var(--casino-ink)" stroke-width="0.8" />
				<circle r="1.4" cx="-1.2" cy="-1.2" fill="white" opacity="0.8" />
			</g>
		</g>
	</svg>
</div>

<style>
	/* Transforms in the SVG's own units, turning round its centre (0, 0) */
	.wheel-spin,
	.ball-spin,
	.ball-drop {
		transform-box: view-box;
		transform-origin: 0 0;
	}
	/* Both slow down to a stop, the ball a touch later than the wheel */
	.wheel-spin {
		transition-property: transform;
		transition-timing-function: cubic-bezier(0.15, 0.6, 0.25, 1);
	}
	.ball-spin {
		transition-property: transform;
		transition-timing-function: cubic-bezier(0.2, 0.55, 0.2, 1);
	}
	/* Off the rim and into the pocket with a little bounce */
	.ball-drop {
		transition-property: transform;
		transition-timing-function: cubic-bezier(0.5, 0, 0.6, 1.6);
	}
	.landed {
		fill: var(--casino-gold-light);
	}
</style>
