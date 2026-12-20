<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import { durationLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { skillLabel, skillLevels } from '$lib/game/skills';
	import { STARVING_AT } from '$lib/game/needs';
	import { GIGS, GIG_LUCK, POWER_PAY, expectedGigPay, getComputer, gigProblem, type Gig } from '$lib/game/computer';
	import { PRIMARY_BUTTON } from '$lib/components/game/buttons';
	import { getCityActions } from '$lib/components/game/cityContext';

	/**
	 * Gigs, the freelance board: work found online that only the computer can
	 * do. Each takes its hours like a shift and pays by your level in its
	 * skill; a better computer pays more and runs the heavy ones.
	 */
	let { game }: { game: Game } = $props();

	const city = getCityActions();

	let computer = $derived(getComputer(game.computerId)!);
	let levels = $derived(skillLevels(game.skills));
	let open = $derived(GIGS.filter((g) => !gigProblem(g, levels, computer)));
	let locked = $derived(GIGS.filter((g) => gigProblem(g, levels, computer)));

	function payRange(gig: Gig): string {
		const pay = expectedGigPay(gig, levels[gig.skill], computer);
		return `${formatMoney(Math.floor(pay * GIG_LUCK.min))}–${formatMoney(Math.ceil(pay * GIG_LUCK.max))}`;
	}

	async function take(gig: Gig) {
		const result = await city.passTime(`gig:${gig.id}`, gig.label, 'At your computer', `/api/games/${game.id}/computer/gig`, {
			body: { gigId: gig.id }
		});
		if (!result) return;
		const levelUp = result.levelUp ? ` ${skillLabel(gig.skill)} is now level ${result.levelUp}.` : '';
		city.setNotice(
			[`Gig done: ${gig.title.toLowerCase()}. ${formatMoney(result.earned)} paid.${levelUp}`, city.passedOutNotice(result)]
				.filter(Boolean)
				.join(' ')
		);
	}
</script>

{#snippet card(gig: Gig, problem: string | null)}
	<article
		class="flex flex-col p-4 rounded-xl border bg-[var(--bg-secondary)] {problem
			? 'border-[var(--border-primary)] opacity-60'
			: 'border-[var(--border-secondary)]'}"
	>
		<div class="flex items-start justify-between gap-3">
			<h3 class="font-semibold text-[var(--text-primary)]">{gig.title}</h3>
			<span class="text-sm font-semibold tabular-nums text-[var(--text-primary)] whitespace-nowrap">{payRange(gig)}</span>
		</div>
		<p class="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
			{durationLabel(gig.minutes)} · {skillLabel(gig.skill)}{gig.minLevel > 0 ? ` ${gig.minLevel}+` : ''} · +{gig.xp} XP
		</p>
		<p class="text-sm text-[var(--text-secondary)] mt-3 flex-1">{gig.brief}</p>
		<div class="mt-4 flex items-center justify-end">
			{#if problem}
				<span class="text-xs text-[var(--text-muted)]">{problem}</span>
			{:else if game.hunger >= STARVING_AT}
				<span class="text-xs text-[var(--text-muted)]">Too hungry to work</span>
			{:else}
				<button onclick={() => take(gig)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
					{city.busy() === `gig:${gig.id}` ? 'Working…' : `Take it · ${durationLabel(gig.minutes)}`}
				</button>
			{/if}
		</div>
	</article>
{/snippet}

<div class="@container h-full overflow-y-auto p-5 space-y-6">
	<div>
		<p class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)]">Freelance board</p>
		<p class="text-sm text-[var(--text-secondary)] mt-1">
			Work from home, paid when it's done. Pay goes up with your skills{#if (POWER_PAY[computer.power] ?? 1) > 1}, and your
				{computer.name.toLowerCase()} adds {Math.round(((POWER_PAY[computer.power] ?? 1) - 1) * 100)}%{/if}. A better computer
			opens heavier work.
		</p>
	</div>

	<section>
		<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-3">Open to you</h2>
		<div class="grid grid-cols-1 @2xl:grid-cols-2 @5xl:grid-cols-3 gap-3">
			{#each open as gig (gig.id)}
				{@render card(gig, null)}
			{/each}
		</div>
	</section>

	{#if locked.length > 0}
		<section>
			<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-3">Out of reach for now</h2>
			<div class="grid grid-cols-1 @2xl:grid-cols-2 @5xl:grid-cols-3 gap-3">
				{#each locked as gig (gig.id)}
					{@render card(gig, gigProblem(gig, levels, computer))}
				{/each}
			</div>
		</section>
	{/if}
</div>
