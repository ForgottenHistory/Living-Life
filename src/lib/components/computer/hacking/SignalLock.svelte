<script lang="ts">
	import { onMount } from 'svelte';
	import { signalMatched, waveOff, waveY, type SignalLock, type Wave } from '$lib/game/hacking';

	/**
	 * An encrypted signal: bring your wave over theirs with three dials, then
	 * lock on. The meter says how close you are.
	 */
	let { lock, busy, onTune }: { lock: SignalLock; busy: boolean; onTune: (wave: Wave) => void } = $props();

	let mine = $state<Wave>({ freq: 50, amp: 50, phase: 50 });
	let canvas = $state<HTMLCanvasElement | null>(null);
	let off = $derived(waveOff(lock.wave, mine));
	let match = $derived(Math.round(100 * Math.max(0, 1 - (off.freq / 60 + off.amp / 80 + off.phase / 50) / 3)));
	let locked = $derived(signalMatched(lock, mine));

	const DIALS = [
		{ id: 'freq', label: 'Frequency' },
		{ id: 'amp', label: 'Strength' },
		{ id: 'phase', label: 'Phase' }
	] as const;

	onMount(() => {
		const g = canvas?.getContext('2d');
		if (!canvas || !g) return;
		const css = getComputedStyle(document.documentElement);
		const colour = (name: string) => css.getPropertyValue(`--hack-${name}`).trim();
		const [green, cyan, line] = [colour('green'), colour('cyan'), colour('line')];
		const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		let frame = 0;
		const draw = (now: number) => {
			const { width: w, height: h } = canvas!;
			g.clearRect(0, 0, w, h);
			g.strokeStyle = line;
			g.lineWidth = 1;
			g.beginPath();
			for (let x = 0; x <= w; x += w / 12) g.rect(x, 0, 0, h);
			for (let y = 0; y <= h; y += h / 6) g.rect(0, y, w, 0);
			g.stroke();
			const plot = (wave: Wave, stroke: string, width: number, jitter: number) => {
				g.strokeStyle = stroke;
				g.lineWidth = width;
				g.beginPath();
				for (let i = 0; i <= w; i += 3) {
					const noise = jitter && !still ? Math.sin(i * 0.9 + now / 40) * jitter : 0;
					const y = h / 2 - waveY(wave, i / w) * h * 0.44 + noise;
					if (i === 0) g.moveTo(i, y);
					else g.lineTo(i, y);
				}
				g.stroke();
			};
			plot(lock.wave, cyan, 7, 2.5);
			plot(mine, green, 3, 0);
			frame = requestAnimationFrame(draw);
		};
		frame = requestAnimationFrame(draw);
		return () => cancelAnimationFrame(frame);
	});
</script>

<div class="w-full max-w-2xl mx-auto space-y-4">
	<canvas bind:this={canvas} width="1100" height="320" class="w-full hack-panel" aria-label="Their signal and yours"></canvas>
	<div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
		{#each DIALS as dial (dial.id)}
			<label class="block">
				<span class="hack-heading flex justify-between"><span>{dial.label}</span><span class="tabular-nums hack-green">{mine[dial.id]}</span></span>
				<input type="range" min="0" max="100" step="1" bind:value={mine[dial.id]} class="hack-range w-full mt-1" style="--fill: {mine[dial.id]}%" />
			</label>
		{/each}
	</div>
	<div class="flex items-center gap-4">
		<div class="flex-1 h-2 rounded-full bg-[var(--hack-line)] overflow-hidden">
			<div class="h-full {locked ? 'bg-[var(--hack-green)]' : 'bg-[var(--hack-amber)]'}" style="width: {match}%"></div>
		</div>
		<span class="text-sm tabular-nums {locked ? 'hack-green' : 'hack-amber'}">{match}%</span>
		<button type="button" class={locked ? 'hack-btn' : 'hack-btn-alt'} disabled={busy} onclick={() => onTune({ ...mine })}>Lock on</button>
	</div>
	<p class="text-xs hack-dim">Lay your thin wave over their thick one. Lock on too early and they hear the static.</p>
</div>
