<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import { getLocation, isOpenAt } from '$lib/game/city';
	import { durationLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { skillLevels } from '$lib/game/skills';
	import {
		CAREERS,
		FIRED_AFTER_MISSES,
		PERFORMANCE_MAX,
		getCareer,
		jobAtRank,
		jobFor,
		performanceTone,
		performanceWord,
		promotionNeeds,
		shiftLabel,
		weeklyPay,
		workdaysLabel,
		type Career
	} from '$lib/game/jobs';
	import { HUSTLES, expectedBuskTips, hustleHoursLabel, hustleOpenAt, COURIER_PAY, COURIER_TIP_MAX, type Hustle } from '$lib/game/hustles';
	import { STARVING_AT } from '$lib/game/needs';
	import ActionRow from './ActionRow.svelte';
	import { PRIMARY_BUTTON, SECTION_HEADING } from './buttons';
	import { getCityActions } from './cityContext';
	import { NEED_FILL, NEED_TEXT } from './tones';

	/**
	 * Careers in the city page's Do here: your rank, performance and what the
	 * next promotion needs; the ladders of the careers where you are; and the
	 * side hustles you can do here. Working a shift stays in the Work rows.
	 */
	let {
		game,
		part = 'all'
	}: {
		game: Game;
		/** 'mine': only your own career (the phone's Career app). 'here': only what this place offers (Do here). */
		part?: 'all' | 'mine' | 'here';
	} = $props();

	const city = getCityActions();

	let here = $derived(getLocation(game.locationId));
	let career = $derived(getCareer(game.jobId));
	let job = $derived(jobFor(game));
	let needs = $derived(promotionNeeds(game));
	let next = $derived(career && job ? (career.ranks[job.rank + 1] ? jobAtRank(career, job.rank + 1) : null) : null);
	let tone = $derived(performanceTone(game.jobPerformance));
	let percent = $derived(Math.max(0, Math.min(100, (game.jobPerformance / PERFORMANCE_MAX) * 100)));
	// Careers at this place you don't have: their ladders, to see where they go
	let laddersHere = $derived(CAREERS.filter((c) => c.locationId === here.id && c.id !== game.jobId));
	let hustlesHere = $derived(HUSTLES.filter((h) => (h.locationId === null ? here.isPublic : h.locationId === here.id)));
	let levels = $derived(skillLevels(game.skills));

	function top(c: Career) {
		return jobAtRank(c, c.ranks.length - 1);
	}

	/** Why a hustle can't be done now, or null. */
	function hustleBlocked(h: Hustle): string | null {
		if (!isOpenAt(here, game.hour)) return `${here.name} is closed`;
		if (!hustleOpenAt(h, game.hour, game.minute)) return `${hustleHoursLabel(h)} only`;
		if (game.hunger >= STARVING_AT) return 'Too hungry';
		return null;
	}

	function payHint(h: Hustle): string {
		if (h.id === 'busking') {
			const expected = expectedBuskTips(levels, game.hour);
			return `tips around ${formatMoney(Math.round(expected))} now, more with creativity and charisma`;
		}
		return `${formatMoney(COURIER_PAY)}–${formatMoney(COURIER_PAY + COURIER_TIP_MAX)} a run`;
	}

	async function hustle(h: Hustle) {
		const result = await city.passTime(`hustle:${h.id}`, h.label, here.name, `/api/games/${game.id}/hustle`, {
			body: { hustleId: h.id },
			withTime: false
		});
		if (result) {
			const done = h.id === 'busking'
				? `You busked for ${durationLabel(h.minutes)} and made ${formatMoney(result.earned)} in tips.`
				: `Delivery done in ${durationLabel(h.minutes)}: ${formatMoney(result.earned)} with the tip.`;
			city.setNotice([done, city.passedOutNotice(result)].filter(Boolean).join(' '));
		}
	}
</script>

{#if career && job && part !== 'here'}
	{#if part === 'all'}<h3 class={SECTION_HEADING}>Career</h3>{/if}
	<ActionRow
		title="{job.title} · {career.field}"
		detail="Rank {job.rank + 1} of {career.ranks.length} · {formatMoney(job.hourlyPay)}/hour · {formatMoney(weeklyPay(job))} a week · {workdaysLabel(job)} {shiftLabel(job)}"
		highlight
	>
		{#snippet below()}
			<div class="mt-3" title="Performance {Math.round(game.jobPerformance)}/{PERFORMANCE_MAX}">
				<div class="flex items-baseline justify-between gap-3">
					<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Performance</p>
					<p class="text-sm font-semibold tabular-nums {NEED_TEXT[tone]}">
						{performanceWord(game.jobPerformance)} · {Math.round(game.jobPerformance)}
					</p>
				</div>
				<div
					class="mt-1.5 h-1 rounded-full bg-[var(--bg-tertiary)] overflow-hidden"
					role="meter"
					aria-label="Performance"
					aria-valuemin={0}
					aria-valuemax={PERFORMANCE_MAX}
					aria-valuenow={Math.round(game.jobPerformance)}
				>
					<div class="h-full rounded-full {NEED_FILL[tone]}" style="width: {percent}%"></div>
				</div>
				{#if game.jobMisses > 0}
					<p class="text-xs text-[var(--error)] mt-2">
						{game.jobMisses} missed {game.jobMisses === 1 ? 'shift' : 'shifts'} in a row. {FIRED_AFTER_MISSES - game.jobMisses} more and you're fired.
					</p>
				{/if}
			</div>

			{#if next}
				<div class="mt-3 pt-3 border-t border-[var(--border-primary)]">
					<p class="text-sm text-[var(--text-primary)]">
						Next: <span class="font-semibold">{next.title}</span>
						<span class="text-[var(--text-muted)] tabular-nums">· {formatMoney(next.hourlyPay)}/hour</span>
					</p>
					<ul class="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
						{#each needs as need (need.label)}
							<li class="text-xs tabular-nums flex items-center gap-1.5 {need.met ? 'text-[var(--success)]' : 'text-[var(--text-muted)]'}">
								<span aria-hidden="true">{need.met ? '✓' : '○'}</span>
								{need.label}: {need.have} / {need.need}
							</li>
						{/each}
					</ul>
					<p class="text-xs text-[var(--text-muted)] mt-2">Promotions come at the end of a shift once everything's met.</p>
				</div>
			{:else}
				<p class="text-xs text-[var(--text-muted)] mt-3">The top of the ladder.</p>
			{/if}

			<details class="mt-3 group">
				<summary class="text-xs text-[var(--text-muted)] cursor-pointer hover:text-[var(--text-secondary)]">The ladder</summary>
				<ol class="mt-2 space-y-1">
					{#each career.ranks as rank, i (rank.title)}
						<li class="text-xs tabular-nums flex justify-between gap-3 {i === job.rank ? 'text-[var(--text-primary)] font-semibold' : 'text-[var(--text-muted)]'}">
							<span>{i + 1}. {rank.title}</span>
							<span>{formatMoney(rank.hourlyPay)}/hour</span>
						</li>
					{/each}
				</ol>
			</details>
		{/snippet}
	</ActionRow>
{/if}

{#if part !== 'mine'}
{#each laddersHere as c (c.id)}
	{@const best = top(c)}
	<ActionRow
		title="{c.field} career: {c.ranks[0].title} → {best.title}"
		detail="{c.ranks.length} ranks · up to {formatMoney(best.hourlyPay)}/hour ({formatMoney(weeklyPay(best))} a week)"
	>
		{#snippet below()}
			<details class="mt-2">
				<summary class="text-xs text-[var(--text-muted)] cursor-pointer hover:text-[var(--text-secondary)]">The ladder</summary>
				<ol class="mt-2 space-y-1">
					{#each c.ranks as rank, i (rank.title)}
						<li class="text-xs tabular-nums flex justify-between gap-3 text-[var(--text-muted)]">
							<span>{i + 1}. {rank.title}</span>
							<span>{formatMoney(rank.hourlyPay)}/hour</span>
						</li>
					{/each}
				</ol>
			</details>
		{/snippet}
	</ActionRow>
{/each}

{#if hustlesHere.length > 0}
	<h3 class={SECTION_HEADING}>Side hustles</h3>
	{#each hustlesHere as h (h.id)}
		{@const blocked = hustleBlocked(h)}
		<ActionRow title={h.title} detail="{durationLabel(h.minutes)} · {payHint(h)}">
			{#if blocked}
				<span class="text-xs text-[var(--text-muted)]">{blocked}</span>
			{:else}
				<button onclick={() => hustle(h)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
					{city.busy() === `hustle:${h.id}` ? 'Going…' : `Go · ${durationLabel(h.minutes)}`}
				</button>
			{/if}
			{#snippet below()}
				<p class="text-sm text-[var(--text-secondary)] mt-2">{h.description}</p>
			{/snippet}
		</ActionRow>
	{/each}
{/if}
{/if}
