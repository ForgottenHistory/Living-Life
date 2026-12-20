<script lang="ts">
	import { onDestroy, type Component } from 'svelte';
	import type { Game } from '$lib/server/db/schema';
	import type { ArcadeSummary } from '$lib/server/services/arcadeService';
	import { DAYS_PER_WEEK, durationLabel } from '$lib/game/clock';
	import { weekOf } from '$lib/game/finance';
	import { formatMoney } from '$lib/game/money';
	import { ARCADE_GAMES, ARCADE_WEEKLY_PRIZE, arcadeMinutes, boardNow, topsBoard, type ArcadeGame, type ArcadeId } from '$lib/game/arcade';
	import { getCityActions } from '$lib/components/game/cityContext';
	import MergeGame from './arcade/MergeGame.svelte';
	import BlocksGame from './arcade/BlocksGame.svelte';
	import SnakeGame from './arcade/SnakeGame.svelte';
	import BricksGame from './arcade/BricksGame.svelte';
	import RunnerGame from './arcade/RunnerGame.svelte';
	import { arcadeSound, blip, fanfare, start, toggleArcadeMute } from './arcade/sounds.svelte';

	/**
	 * The Arcade: five small games on the home computer, each with a weekly
	 * leaderboard against rivals online. Top a board when the week ends for a
	 * prize. Time passes as you play (a real minute is a game minute): the server
	 * times the round from its start to the score being sent.
	 */
	let { game, arcade }: { game: Game; arcade: ArcadeSummary } = $props();

	const city = getCityActions();

	const GAMES: Record<ArcadeId, Component<{ score?: number; onFinish: (score: number) => void }>> = {
		merge: MergeGame,
		blocks: BlocksGame,
		snake: SnakeGame,
		bricks: BricksGame,
		runner: RunnerGame
	};

	let week = $derived(weekOf(game.day));
	let dayOfWeek = $derived(((game.day - 1) % DAYS_PER_WEEK) + 1);
	let closes = $derived(dayOfWeek === DAYS_PER_WEEK ? 'tonight at midnight' : `in ${DAYS_PER_WEEK + 1 - dayOfWeek} days`);

	const board = (id: ArcadeId) => boardNow(game.id, week, id, dayOfWeek, game.hour, arcade.week[id] ?? null);
	const rank = (id: ArcadeId) => board(id).findIndex((e) => e.you) + 1;
	const wonLastWeek = (id: ArcadeId) => arcade.lastWeek[id] !== undefined && topsBoard(game.id, week - 1, id, arcade.lastWeek[id]!);
	const tint = (g: ArcadeGame) => `--tint: var(${g.tint})`;
	const fmt = (n: number) => n.toLocaleString('en-US');

	// What's on screen: the hub, or one game (before, during or after a round)
	let open = $state<ArcadeGame | null>(null);
	let stage = $state<'ready' | 'playing' | 'sending' | 'done'>('ready');
	let score = $state(0);
	/** Round number, so Play again mounts a fresh game. */
	let round = $state(0);
	let result = $state<{ score: number; best: number; newBest: boolean; minutes: number } | null>(null);
	/** Real time since the round started, shown while you play (the server keeps its own). */
	let startedAt = 0;
	let elapsed = $state(0);
	let ticker: ReturnType<typeof setInterval> | null = null;

	function stopTicker() {
		if (ticker) clearInterval(ticker);
		ticker = null;
	}
	onDestroy(stopTicker);

	function choose(g: ArcadeGame) {
		blip();
		open = g;
		stage = 'ready';
	}

	async function play() {
		if (!open) return;
		const ok = await city.act(`arcade-start:${open.id}`, `/api/games/${game.id}/computer/arcade/start`);
		if (!ok) return;
		score = 0;
		result = null;
		round++;
		stage = 'playing';
		startedAt = Date.now();
		elapsed = 0;
		stopTicker();
		ticker = setInterval(() => (elapsed = Date.now() - startedAt), 1000);
		start();
	}

	async function finish(final: number) {
		if (!open || stage !== 'playing') return;
		stage = 'sending';
		stopTicker();
		const sent = await city.act(`arcade:${open.id}`, `/api/games/${game.id}/computer/arcade`, { arcadeId: open.id, score: final });
		result = sent ? { score: sent.score, best: sent.best, newBest: sent.newBest, minutes: sent.minutes } : null;
		if (sent) city.setNotice(city.passedOutNotice(sent));
		score = final;
		stage = 'done';
		if (result?.newBest) fanfare(rank(open.id) === 1);
	}

	function back() {
		blip();
		open = null;
		stage = 'ready';
	}
</script>

{#snippet muteButton()}
	<button
		type="button"
		onclick={toggleArcadeMute}
		aria-pressed={arcadeSound.muted}
		aria-label={arcadeSound.muted ? 'Turn sound on' : 'Mute'}
		title={arcadeSound.muted ? 'Turn sound on' : 'Mute'}
		class="w-8 h-8 flex-shrink-0 rounded-full flex items-center justify-center border-2 border-[var(--arcade-cyan)]/70 text-[var(--arcade-cyan)] hover:bg-[var(--arcade-cyan)]/20 transition"
	>
		<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			<path d="M11 5 6 9H2v6h4l5 4V5z" fill="currentColor" />
			{#if arcadeSound.muted}
				<path d="m23 9-6 6M17 9l6 6" />
			{:else}
				<path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
			{/if}
		</svg>
	</button>
{/snippet}

{#snippet leaderboard(g: ArcadeGame)}
	{@const entries = board(g.id)}
	<div class="arcade-panel p-4" style={tint(g)}>
		<div class="flex items-baseline justify-between gap-2">
			<h3 class="text-xs font-bold uppercase tracking-[0.15em] arcade-tint">This week's board</h3>
			<span class="text-[0.7rem] arcade-dim">closes {closes}</span>
		</div>
		{#if entries.length === 0}
			<p class="text-sm arcade-dim mt-3">Nobody's posted a score yet this week. Be the first.</p>
		{:else}
			<ol class="mt-3 space-y-0.5">
				{#each entries as entry, i (entry.name)}
					<li class="flex items-center gap-2 px-2 py-1 rounded-lg text-sm {entry.you ? 'arcade-you font-bold' : ''}">
						<span class="w-6 tabular-nums {i === 0 ? 'arcade-gold font-black' : 'arcade-dim'}">{i === 0 ? '★' : `${i + 1}`}</span>
						<span class="flex-1 truncate {entry.you ? 'arcade-gold' : ''}">{entry.name}</span>
						<span class="tabular-nums">{fmt(entry.score)}</span>
					</li>
				{/each}
			</ol>
		{/if}
		<p class="text-xs arcade-dim mt-3">
			On top when the week ends: <span class="arcade-gold font-bold">{formatMoney(ARCADE_WEEKLY_PRIZE)}</span>. More rivals post as the week goes on.
		</p>
		{#if arcade.allTime[g.id] !== undefined}
			<p class="text-xs arcade-dim mt-1">Your best ever: <span class="font-semibold tabular-nums">{fmt(arcade.allTime[g.id]!)}</span> {g.unit}</p>
		{/if}
	</div>
{/snippet}

<div class="@container h-full overflow-hidden arcade-bg">
	{#if !open}
		<!-- The hub -->
		<div class="h-full overflow-y-auto p-5 space-y-5">
			<div>
				<div class="flex items-center justify-between gap-3">
					<h2 class="arcade-title text-3xl">ARCADE</h2>
					{@render muteButton()}
				</div>
				<p class="text-sm arcade-dim mt-1">
					Five games, a leaderboard each. Top a board when the week ends and win
					<span class="arcade-gold font-bold">{formatMoney(ARCADE_WEEKLY_PRIZE)}</span>. Boards close {closes}. Time passes as you
					play: a minute here is a minute in your day.
				</p>
			</div>
			<div class="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 gap-3">
				{#each ARCADE_GAMES as g (g.id)}
					{@const mine = arcade.week[g.id]}
					{@const place = mine !== undefined ? rank(g.id) : 0}
					{@const leader = board(g.id)[0]}
					<button type="button" class="arcade-card text-left p-4 flex flex-col" style={tint(g)} onclick={() => choose(g)}>
						<div class="flex items-start justify-between gap-2">
							<h3 class="text-lg font-black arcade-tint">{g.title}</h3>
							{#if place === 1}
								<span class="text-[0.7rem] font-bold px-2 py-0.5 rounded-full arcade-you arcade-gold whitespace-nowrap">★ On top</span>
							{:else if place > 0}
								<span class="text-[0.7rem] font-bold px-2 py-0.5 rounded-full bg-[var(--arcade-ink)] arcade-dim whitespace-nowrap">#{place}</span>
							{/if}
						</div>
						<p class="text-sm arcade-dim mt-1 flex-1">{g.pitch}</p>
						<div class="mt-4 flex items-end justify-between gap-3 text-xs">
							<div>
								<p class="arcade-dim uppercase tracking-wider text-[0.65rem]">Your best this week</p>
								<p class="text-base font-bold tabular-nums">{mine !== undefined ? fmt(mine) : '—'}</p>
							</div>
							<div class="text-right min-w-0">
								<p class="arcade-dim uppercase tracking-wider text-[0.65rem]">Leading</p>
								<p class="font-semibold truncate tabular-nums {leader?.you ? 'arcade-gold' : ''}">
									{leader ? `${leader.name} · ${fmt(leader.score)}` : 'Nobody yet'}
								</p>
							</div>
						</div>
						{#if wonLastWeek(g.id)}
							<p class="mt-3 text-xs font-bold arcade-lime">Won last week's board</p>
						{/if}
					</button>
				{/each}
			</div>
		</div>
	{:else}
		<!-- One game -->
		{@const Play = GAMES[open.id]}
		<div class="h-full flex flex-col" style={tint(open)}>
			<div class="flex items-center gap-3 px-4 py-2.5 border-b border-[var(--arcade-grid)]">
				<button type="button" class="arcade-btn-alt !py-1 !px-3 text-sm" onclick={back} disabled={stage === 'sending' || stage === 'playing'}>← Arcade</button>
				<h2 class="text-lg font-black arcade-tint flex-1 truncate">{open.title}</h2>
				{#if stage === 'playing'}
					<span class="text-xs tabular-nums arcade-dim" title="Game time passing as you play">⏱ {durationLabel(arcadeMinutes(elapsed))}</span>
					<span class="text-sm font-bold tabular-nums arcade-gold">{fmt(score)}</span>
					<button type="button" class="arcade-btn-alt !py-1 !px-3 text-sm" onclick={() => finish(score)}>End round</button>
				{/if}
				{@render muteButton()}
			</div>
			<div class="flex-1 min-h-0 overflow-y-auto flex flex-col @3xl:flex-row gap-4 p-4">
				<div class="flex-1 min-h-[16rem] min-w-0 flex items-center justify-center">
					{#if stage === 'playing'}
						{#key round}
							<Play bind:score onFinish={finish} />
						{/key}
					{:else if stage === 'sending'}
						<div class="w-8 h-8 border-2 border-[var(--arcade-cyan)] border-t-transparent rounded-full animate-spin" role="status" aria-label="Saving your score"></div>
					{:else if stage === 'done'}
						<div class="arcade-panel arcade-pop p-6 text-center w-full max-w-sm">
							<p class="text-xs uppercase tracking-[0.2em] arcade-dim">Round over</p>
							<p class="text-5xl font-black tabular-nums arcade-gold mt-2">{fmt(score)}</p>
							<p class="text-sm arcade-dim">{open.unit}</p>
							{#if result}
								<p class="mt-1 text-xs arcade-dim">{durationLabel(result.minutes)} went by</p>
								{#if result.newBest}
									<p class="mt-3 font-black arcade-pink">New best this week!</p>
								{:else}
									<p class="mt-3 text-sm arcade-dim">Your best this week: {fmt(result.best)}</p>
								{/if}
								<p class="mt-1 text-sm">
									{#if rank(open.id) === 1}
										<span class="arcade-gold font-bold">★ You're on top of the board</span>
									{:else}
										You're <span class="font-bold">#{rank(open.id)}</span> on the board
									{/if}
								</p>
							{:else}
								<p class="mt-3 text-sm text-[var(--error)]">The score wasn't saved.</p>
							{/if}
							<div class="mt-5 flex justify-center gap-2">
								<button type="button" class="arcade-btn" onclick={play} disabled={city.busy() !== null}>Play again</button>
								<button type="button" class="arcade-btn-alt" onclick={back}>Back</button>
							</div>
						</div>
					{:else}
						<div class="arcade-panel p-6 text-center w-full max-w-md">
							<p class="text-sm arcade-dim">{open.pitch}</p>
							<p class="text-sm mt-3">{open.howTo}</p>
							<button type="button" class="arcade-btn mt-5" onclick={play} disabled={city.busy() !== null}>Play</button>
							<p class="text-xs arcade-dim mt-3">Time passes as you play: a minute here is a minute in your day.</p>
						</div>
					{/if}
				</div>
				{#if stage !== 'playing'}
					<div class="@3xl:w-72 flex-shrink-0 @3xl:overflow-y-auto">
						{@render leaderboard(open)}
					</div>
				{/if}
			</div>
		</div>
	{/if}
</div>
