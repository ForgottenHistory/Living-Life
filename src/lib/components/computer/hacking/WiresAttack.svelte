<script lang="ts">
	import { WIRES } from '$lib/game/hackAttacks';
	import type { Tier } from '$lib/game/hacking';
	import { catchIt, thud } from './sounds.svelte';

	/** A tangle of wires, one of them theirs: follow it by eye and cut it where it comes out. */
	let { tier, onDone }: { tier: Tier; onDone: (won: boolean) => void } = $props();

	// svelte-ignore state_referenced_locally
	const { wires, cuts } = WIRES[tier];
	const W = 760;
	const ROW = 62;
	const COLUMNS = [60, 270, 490, 690];
	/** A wrong one blinds you for this long. */
	const SPARKS_MS = 2500;

	const order = () => {
		const list = Array.from({ length: wires }, (_, i) => i);
		for (let i = list.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[list[i], list[j]] = [list[j], list[i]];
		}
		return list;
	};
	/** Which row each wire is in at every column. */
	const tangle = () => ({ rows: COLUMNS.map(order), theirs: Math.floor(Math.random() * wires) });

	let now = $state(tangle());
	let cut = $state(0);
	let sparks = $state<number | null>(null);

	const y = (row: number) => ROW / 2 + row * ROW;
	const path = (wire: number) =>
		COLUMNS.slice(1).reduce((d, x, i) => {
			const [from, a, b] = [COLUMNS[i], y(now.rows[i][wire]), y(now.rows[i + 1][wire])];
			const mid = (from + x) / 2;
			return `${d}C${mid} ${a} ${mid} ${b} ${x} ${b}`;
		}, `M${COLUMNS[0]} ${y(now.rows[0][wire])}`);

	function snip(wire: number) {
		if (sparks !== null || cut >= cuts) return;
		if (wire === now.theirs) {
			catchIt(cut * 2);
			if (++cut >= cuts) onDone(true);
			else now = tangle();
		} else {
			thud();
			sparks = wire;
			setTimeout(() => (sparks = null), SPARKS_MS);
		}
	}
</script>

<div class="w-full space-y-3" style="max-width: calc(50vh * {W} / {wires * ROW})">
	<div class="relative">
		<svg viewBox="0 0 {W} {wires * ROW}" class="w-full hack-panel {sparks !== null ? 'opacity-40' : ''}" fill="none" stroke-linecap="round">
			{#each { length: wires }, wire (wire)}
				<path d={path(wire)} stroke="var(--hack-bg)" stroke-width="13" />
				<path d={path(wire)} stroke="var(--hack-dim)" stroke-width="5" />
			{/each}
			{#each { length: wires }, wire (wire)}
				{@const theirs = wire === now.theirs}
				<circle cx={COLUMNS[0] - 20} cy={y(now.rows[0][wire])} r="14" fill={theirs ? 'var(--hack-red)' : 'var(--hack-line)'} />
				{#if theirs}<path d="M{COLUMNS[0] - 20} {y(now.rows[0][wire])}h24" stroke="var(--hack-red)" stroke-width="7" />{/if}
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<g role="button" tabindex="-1" aria-label="Cut the wire in row {now.rows[COLUMNS.length - 1][wire] + 1}" class="cursor-pointer group" onclick={() => snip(wire)}>
					<rect
						x={COLUMNS[COLUMNS.length - 1] - 2}
						y={y(now.rows[COLUMNS.length - 1][wire]) - 23}
						width="60"
						height="46"
						rx="8"
						stroke-width="3"
						class="group-hover:fill-[var(--hack-green)]/40 {sparks === wire ? 'fill-[var(--hack-red)] stroke-[var(--hack-red)]' : 'fill-[var(--hack-bg)] stroke-[var(--hack-green)]'}"
					/>
					<text x={COLUMNS[COLUMNS.length - 1] + 28} y={y(now.rows[COLUMNS.length - 1][wire])} text-anchor="middle" dominant-baseline="central" font-size="18" font-weight="800" fill="var(--hack-green)">CUT</text>
				</g>
			{/each}
		</svg>
		{#if sparks !== null}<p class="absolute inset-0 flex items-center justify-center text-4xl font-black hack-amber">WRONG WIRE</p>{/if}
	</div>
	<p class="text-base font-bold hack-green tabular-nums">{cuts - cut} to cut</p>
</div>
